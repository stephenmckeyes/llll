"use server";

// ---------------------------------------------------------------------------
// Sleep and nutrition behind /levels (migrations 0110, 0115, 0120). Private.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { archiveActivity } from "@/app/actions/activities";
import { asCompletionEntry, type FormSchema } from "@/lib/domain/entries";
import { WINDOW_DAYS, addDaysTo, isClock, toClock, toMin, type HealthKey, type LinkedActivity } from "@/lib/domain/health";
import {
  DAYS_FOLLOWED_FIELD,
  FOLLOW_DAILY,
  FOLLOW_WEEKLY,
  hasFood,
  nutritionActivities,
  parsePlan,
  type NutritionPlan,
} from "@/lib/domain/nutrition";
import { generateInstances } from "@/lib/domain/rhythms";
import { FALL_ASLEEP, sleepActivities, type SleepLog, type SleepTarget } from "@/lib/domain/sleep";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };
const FAILED = { error: "Couldn't save that. Try again." };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export type HealthData = {
  logs: SleepLog[];
  target: SleepTarget | null;
  /** What these pages put on the calendar and is still there. */
  linked: LinkedActivity[];
  plan: NutritionPlan | null;
  /** Days marked in the last two weeks, from the linked activities. */
  followed: { followed: number; marked: number };
};

export async function getHealth(today: string): Promise<HealthData> {
  const { supabase, user } = await authed();
  const from = addDaysTo(today, 1 - WINDOW_DAYS);
  const [logs, target, changes, plan] = await Promise.all([
    supabase.from("health_logs").select("day, bed, asleep, awake, fall_asleep_min").eq("user_id", user.id).gte("day", from).lte("day", today),
    supabase.from("sleep_targets").select("bed, wake").eq("user_id", user.id).maybeSingle(),
    supabase.from("health_changes").select("id, area, kind, activity_id, activities(archived_at)").eq("user_id", user.id).eq("closed", false),
    supabase.from("nutrition_plans").select("plan").eq("user_id", user.id).order("day", { ascending: false }).limit(1).maybeSingle(),
  ]);
  for (const r of [logs, target, changes, plan]) if (r.error) console.error("getHealth:", r.error.message);
  // Dropped or deleted from the calendar itself = no longer linked.
  const live = ((changes.data ?? []) as unknown as Array<
    LinkedActivity & { activity_id: string | null; activities: { archived_at: string | null } | null }
  >).filter((c) => c.activities && !c.activities.archived_at);
  return {
    logs: (logs.data ?? []) as SleepLog[],
    target: (target.data as SleepTarget | null) ?? null,
    linked: live.map(({ id, area, kind }) => ({ id, area, kind })),
    plan: parsePlan((plan.data as { plan: unknown } | null)?.plan),
    followed: await daysFollowed(
      supabase,
      live.find((c) => c.kind === FOLLOW_DAILY)?.activity_id ?? null,
      live.find((c) => c.kind === FOLLOW_WEEKLY)?.activity_id ?? null,
      from,
      today
    ),
  };
}

/** The daily tap wins over the weekly check-in, since it's exact. */
async function daysFollowed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  daily: string | null,
  weekly: string | null,
  from: string,
  to: string
): Promise<HealthData["followed"]> {
  if (daily) {
    const { data } = await supabase
      .from("activity_instances")
      .select("status")
      .eq("activity_id", daily)
      .in("status", ["completed", "missed"])
      .gte("scheduled_for", from)
      .lte("scheduled_for", to);
    if (data?.length) return { followed: data.filter((x) => x.status === "completed").length, marked: data.length };
  }
  if (weekly) {
    const { data } = await supabase
      .from("completion_instances")
      .select("activity_instances!inner(activity_id, scheduled_for), completions(entry, deleted_at)")
      .eq("activity_instances.activity_id", weekly)
      .gte("activity_instances.scheduled_for", from);
    const weeks = ((data ?? []) as unknown as Array<{ completions: { entry: unknown; deleted_at: string | null } | null }>).flatMap(
      (r) => {
        const e = r.completions && !r.completions.deleted_at ? asCompletionEntry(r.completions.entry) : null;
        const days = e?.kind === "form" ? e.answers[DAYS_FOLLOWED_FIELD] : null;
        return typeof days === "number" ? [Math.min(Math.max(days, 0), 7)] : [];
      }
    );
    return { followed: weeks.reduce((a, b) => a + b, 0), marked: weeks.length * 7 };
  }
  return { followed: 0, marked: 0 };
}

/** A day within the last week, in any time zone. */
const validDay = (day: unknown): day is string => {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  return t <= Date.now() + 86400000 && t >= Date.now() - 9 * 86400000;
};

// ---- Sleep -------------------------------------------------------------------

/** `bed` = lights out; null clears the night. */
export async function saveNight(
  day: string,
  night: { bed: string; awake: string; fallAsleepMin: number } | null
): Promise<Result> {
  if (!validDay(day)) return { error: "Pick a day in the last week." };
  if (night && (!isClock(night.bed) || !isClock(night.awake) || night.bed === night.awake))
    return { error: "Add when you went to bed and when you got up." };
  if (night && !FALL_ASLEEP.some((x) => x.min === night.fallAsleepMin)) return FAILED;
  const { supabase, user } = await authed();
  const { error } = await supabase.from("health_logs").upsert(
    {
      user_id: user.id,
      day,
      bed: night?.bed ?? null,
      awake: night?.awake ?? null,
      fall_asleep_min: night?.fallAsleepMin ?? null,
      asleep: night ? toClock(toMin(night.bed) + night.fallAsleepMin) : null,
    },
    { onConflict: "user_id,day" }
  );
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** Moves whatever sleep activities are on the calendar to the new times. */
export async function setSleepTarget(target: SleepTarget): Promise<Result> {
  if (!isClock(target.bed) || !isClock(target.wake) || target.bed === target.wake)
    return { error: "Add a bedtime and a wake time." };
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("sleep_targets")
    .upsert({ user_id: user.id, bed: target.bed, wake: target.wake }, { onConflict: "user_id" });
  if (error) return FAILED;
  const { data } = await supabase
    .from("health_changes")
    .select("kind, activity_id")
    .eq("user_id", user.id)
    .eq("area", "sleep")
    .eq("closed", false);
  const times = new Map(sleepActivities(target).map((a) => [a.kind, a.time]));
  await Promise.all(
    (data ?? []).flatMap((c) => {
      const time = times.get(c.kind as string);
      return time && c.activity_id
        ? [supabase.from("activities").update({ scheduled_times: [time] }).eq("id", c.activity_id).eq("user_id", user.id)]
        : [];
    })
  );
  revalidatePath("/levels", "layout");
  revalidatePath("/");
  return { ok: true };
}

// ---- Nutrition -----------------------------------------------------------------

/** Replaces today's plan; earlier days stay as history. */
export async function saveNutritionPlan(today: string, input: NutritionPlan): Promise<Result> {
  if (!validDay(today)) return FAILED;
  const plan = parsePlan(input);
  if (!plan) return { error: "Something in the plan isn't valid. Check the amounts." };
  if (!hasFood(plan)) return { error: "Add at least one food first." };
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("nutrition_plans")
    .upsert({ user_id: user.id, day: today, plan }, { onConflict: "user_id,day" });
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

// ---- On the calendar -------------------------------------------------------------

/** How far ahead to fill in; the calendar keeps extending it from there. */
const DAYS_AHEAD = 60;

export async function addHealthActivity(area: HealthKey, kind: string, today: string): Promise<Result> {
  if (!validDay(today)) return FAILED;
  const { supabase, user } = await authed();
  const data = await getHealth(today);
  if (data.linked.some((c) => c.area === area && c.kind === kind)) return { ok: true };
  const item = (area === "sleep" ? (data.target ? sleepActivities(data.target) : []) : data.plan ? nutritionActivities() : []).find(
    (a) => a.kind === kind
  );
  if (!item) return { error: "Reload the page and try again." };
  // One that was dropped from the calendar itself is done with.
  await supabase.from("health_changes").update({ closed: true }).eq("user_id", user.id).eq("area", area).eq("kind", kind).eq("closed", false);

  const rhythm = item.weekly ? { type: "weekdays" as const, days: ["sun" as const] } : { type: "daily" as const };
  const form: FormSchema | null = item.weekly
    ? { fields: [{ id: DAYS_FOLLOWED_FIELD, type: "number", label: "Days I followed my food plan this week", required: true, min: 0, max: 7 }] }
    : null;
  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
      user_id: user.id,
      name: item.name,
      rhythm,
      start_date: today,
      scheduled_times: item.time ? [item.time] : [],
      ...(form ? { entry_kind: "form", entry_schema: form } : {}),
    })
    .select("id")
    .single();
  if (error || !activity) return FAILED;
  const { error: e2 } = await supabase.from("activity_instances").insert(
    generateInstances(rhythm, { from: today, to: addDaysTo(today, DAYS_AHEAD) }).map((i) => ({
      activity_id: activity.id as string,
      scheduled_for: i.scheduledFor,
      status: "pending" as const,
    }))
  );
  const { error: e3 } = e2
    ? { error: e2 }
    : await supabase
        .from("health_changes")
        .insert({ user_id: user.id, area, kind, start_day: today, activity_id: activity.id });
  if (e3) {
    // Don't leave half of it behind.
    await supabase.from("activities").delete().eq("id", activity.id).eq("user_id", user.id);
    return FAILED;
  }
  revalidatePath("/levels", "layout");
  revalidatePath("/");
  return { ok: true };
}

/** Takes it off the calendar; what was marked stays in the history. */
export async function removeHealthActivity(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("health_changes")
    .update({ closed: true })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("closed", false)
    .select("activity_id")
    .maybeSingle();
  if (error || !data) return FAILED;
  if (data.activity_id) await archiveActivity(data.activity_id as string);
  revalidatePath("/levels", "layout");
  return { ok: true };
}
