"use server";

// ---------------------------------------------------------------------------
// Sleep and nutrition behind /levels (migrations 0110, 0115, 0120, 0138). Private.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { archiveActivity } from "@/app/actions/activities";
import { FILLED_AHEAD } from "@/lib/domain/day-window";
import { WINDOW_DAYS, addDaysTo, isClock, toClock, toMin, type HealthKey, type LinkedActivity } from "@/lib/domain/health";
import {
  FOLLOW_DAILY,
  MAX_PLANS,
  PLAN_NAME,
  SWAP_CHECKS,
  followedIn,
  hasFood,
  nutritionActivities,
  parsePlan,
  stretchesOf,
  swapScore,
  type FoodDay,
  type FoodPlan,
  type NutritionPlan,
  type Stretch,
} from "@/lib/domain/nutrition";
import { generateInstances } from "@/lib/domain/rhythms";
import { FALL_ASLEEP, sleepActivities, type SleepLog, type SleepTarget } from "@/lib/domain/sleep";
import { allRows } from "@/lib/supabase/all-rows";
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
  /** The food plan they're on now. */
  plan: NutritionPlan | null;
  /** The last two weeks, for the days that say how eating went. */
  foodDays: FoodDay[];
  /** Of those, the days since they started this plan. */
  followed: { followed: number; marked: number };
};

export async function getHealth(today: string): Promise<HealthData> {
  const { supabase, user } = await authed();
  const from = addDaysTo(today, 1 - WINDOW_DAYS);
  const [logs, target, changes, plan, food] = await Promise.all([
    supabase.from("health_logs").select("day, bed, asleep, awake, fall_asleep_min").eq("user_id", user.id).gte("day", from).lte("day", today),
    supabase.from("sleep_targets").select("bed, wake").eq("user_id", user.id).maybeSingle(),
    supabase.from("health_changes").select("id, area, kind, activity_id, activities(archived_at)").eq("user_id", user.id).eq("closed", false),
    supabase.from("food_plan_starts").select("day, food_plans(plan)").eq("user_id", user.id).lte("day", today).order("day", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("nutrition_days").select("day, score, swap").eq("user_id", user.id).gte("day", from).lte("day", today),
  ]);
  for (const r of [logs, target, changes, plan, food]) if (r.error) console.error("getHealth:", r.error.message);
  // Dropped or deleted from the calendar itself = no longer linked.
  const live = ((changes.data ?? []) as unknown as Array<
    LinkedActivity & { activity_id: string | null; activities: { archived_at: string | null } | null }
  >).filter((c) => c.activities && !c.activities.archived_at);
  const foodDays = await withTaps(
    supabase,
    ((food.data ?? []) as Array<FoodDay>).map((d) => ({ ...d, score: Number(d.score) })),
    live.flatMap((c) => (c.kind === FOLLOW_DAILY && c.activity_id ? [c.activity_id] : [])),
    from,
    today
  );
  const now = plan.data as unknown as { day: string; food_plans: { plan: unknown } | null } | null;
  return {
    logs: (logs.data ?? []) as SleepLog[],
    target: (target.data as SleepTarget | null) ?? null,
    linked: live.map(({ id, area, kind }) => ({ id, area, kind })),
    plan: parsePlan(now?.food_plans?.plan),
    foodDays,
    followed: followedIn(foodDays, now?.day ?? from, null),
  };
}

/** A day that was only marked on the calendar counts as followed or not. What was said here wins. */
async function withTaps(
  supabase: Awaited<ReturnType<typeof createClient>>,
  said: FoodDay[],
  daily: string[],
  from: string,
  to: string
): Promise<FoodDay[]> {
  if (daily.length === 0) return said;
  const { data } = await allRows((a, z) =>
    supabase
      .from("activity_instances")
      .select("status, scheduled_for")
      .in("activity_id", daily)
      .in("status", ["completed", "missed"])
      .gte("scheduled_for", from)
      .lte("scheduled_for", to)
      .order("scheduled_for")
      .order("id")
      .range(a, z)
  );
  const known = new Set(said.map((d) => d.day));
  return [
    ...said,
    ...((data ?? []) as Array<{ status: string; scheduled_for: string }>)
      .filter((x) => !known.has(x.scheduled_for))
      .map((x) => ({ day: x.scheduled_for, score: x.status === "completed" ? 1 : 0, swap: null })),
  ];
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

export type FoodPlans = {
  /** In the order they were made. */
  plans: FoodPlan[];
  /** Which one when, newest first. */
  stretches: Stretch[];
  /** Every day that was marked since the first plan. */
  days: FoodDay[];
};

/** All of their plans and how each went, for the Nutrition page. */
export async function getFoodPlans(today: string): Promise<FoodPlans> {
  const { supabase, user } = await authed();
  const [plans, starts, taps] = await Promise.all([
    supabase.from("food_plans").select("id, name, plan").eq("user_id", user.id).order("created_at").order("id"),
    supabase.from("food_plan_starts").select("day, plan_id").eq("user_id", user.id).lte("day", today).order("day"),
    // Taken off the calendar or not: the days it was marked still happened.
    supabase.from("health_changes").select("activity_id").eq("user_id", user.id).eq("kind", FOLLOW_DAILY).not("activity_id", "is", null),
  ]);
  for (const r of [plans, starts, taps]) if (r.error) console.error("getFoodPlans:", r.error.message);
  const stretches = stretchesOf(((starts.data ?? []) as Array<{ day: string; plan_id: string }>).map((s) => ({ day: s.day, planId: s.plan_id })));
  const first = stretches[stretches.length - 1]?.from;
  const { data: said } = first
    ? await allRows((a, z) =>
        supabase.from("nutrition_days").select("day, score, swap").eq("user_id", user.id).gte("day", first).lte("day", today).order("day").range(a, z)
      )
    : { data: [] };
  return {
    plans: ((plans.data ?? []) as Array<{ id: string; name: string; plan: unknown }>).flatMap((p) => {
      const plan = parsePlan(p.plan);
      return plan ? [{ id: p.id, name: p.name, plan }] : [];
    }),
    stretches,
    days: first
      ? await withTaps(
          supabase,
          ((said ?? []) as FoodDay[]).map((d) => ({ ...d, score: Number(d.score) })),
          [...new Set((taps.data ?? []).map((t) => t.activity_id as string))],
          first,
          today
        )
      : [],
  };
}

/** A new plan (`id` = null) or changes to one. The very first is followed from today. */
export async function saveFoodPlan(
  today: string,
  input: { id: string | null; name: string; plan: NutritionPlan }
): Promise<{ ok: true; id: string } | { error: string }> {
  if (!validDay(today)) return FAILED;
  const plan = parsePlan(input.plan);
  const name = typeof input.name === "string" ? input.name.trim().slice(0, PLAN_NAME) : "";
  if (!plan) return { error: "Something in the plan isn't valid. Check the amounts." };
  if (!hasFood(plan)) return { error: "Add at least one food first." };
  if (!name) return { error: "Give the plan a name." };
  const { supabase, user } = await authed();
  let id = input.id;
  if (id) {
    const { data, error } = await supabase.from("food_plans").update({ name, plan }).eq("id", id).eq("user_id", user.id).select("id").maybeSingle();
    if (error || !data) return FAILED;
  } else {
    const { count } = await supabase.from("food_plans").select("id", { count: "exact", head: true }).eq("user_id", user.id);
    if ((count ?? 0) >= MAX_PLANS) return { error: `That's ${MAX_PLANS} plans already. Delete one you don't need first.` };
    const { data, error } = await supabase.from("food_plans").insert({ user_id: user.id, name, plan }).select("id").single();
    if (error || !data) return FAILED;
    id = data.id as string;
    const { data: started } = await supabase.from("food_plan_starts").select("day").eq("user_id", user.id).limit(1);
    if (started?.length === 0) await supabase.from("food_plan_starts").insert({ user_id: user.id, day: today, plan_id: id });
  }
  revalidatePath("/levels", "layout");
  return { ok: true, id };
}

/** From today on, this one. */
export async function startFoodPlan(id: string, today: string): Promise<Result> {
  if (!validDay(today)) return FAILED;
  const { supabase, user } = await authed();
  const { error } = await supabase.from("food_plan_starts").upsert({ user_id: user.id, day: today, plan_id: id }, { onConflict: "user_id,day" });
  if (error) return FAILED;
  await mergeStarts(supabase, user.id);
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** They started the one they're on earlier or later than it says: after the one before it, up to today. */
export async function moveFoodPlanStart(to: string, today: string): Promise<Result> {
  if (!validDay(today) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to > today) return { error: "Pick a day up to today." };
  const { supabase, user } = await authed();
  const { data } = await supabase.from("food_plan_starts").select("day").eq("user_id", user.id).lte("day", today).order("day", { ascending: false }).limit(2);
  const [now, before] = (data ?? []).map((x) => x.day as string);
  if (!now) return FAILED;
  if (before && to <= before) return { error: "That's before you started the plan before it." };
  const { error } = await supabase.from("food_plan_starts").update({ day: to }).eq("user_id", user.id).eq("day", now);
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** Gone, and its days with it: the plan before it then ran until the next one. */
export async function deleteFoodPlan(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("food_plans").delete().eq("id", id).eq("user_id", user.id);
  if (error) return FAILED;
  await mergeStarts(supabase, user.id);
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** Going from a plan to the same plan isn't a start. */
async function mergeStarts(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data } = await supabase.from("food_plan_starts").select("day, plan_id").eq("user_id", userId).order("day");
  const all = (data ?? []) as Array<{ day: string; plan_id: string }>;
  const extra = all.filter((s, i) => i > 0 && all[i - 1].plan_id === s.plan_id).map((s) => s.day);
  if (extra.length > 0) await supabase.from("food_plan_starts").delete().eq("user_id", userId).in("day", extra);
}

/** How a day went against the plan. `swap` = the answers about what was eaten instead. */
export async function saveFoodDay(day: string, how: { score: 0 | 0.5 | 1 } | { swap: boolean[] }): Promise<Result> {
  if (!validDay(day)) return { error: "Pick a day in the last week." };
  const swap = "swap" in how ? how.swap : null;
  if (swap && (!Array.isArray(swap) || swap.length !== SWAP_CHECKS.length || swap.some((x) => typeof x !== "boolean"))) return FAILED;
  const score = "swap" in how ? swapScore(how.swap) : how.score;
  if (!(score >= 0 && score <= 1)) return FAILED;
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("nutrition_days")
    .upsert({ user_id: user.id, day, score, swap, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

// ---- On the calendar -------------------------------------------------------------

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
  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
      user_id: user.id,
      name: item.name,
      rhythm,
      start_date: today,
      scheduled_times: item.time ? [item.time] : [],
      ...(item.weekly ? { notes: "In Levels, Nutrition: tap how each day went." } : {}),
    })
    .select("id")
    .single();
  if (error || !activity) return FAILED;
  const { error: e2 } = await supabase.from("activity_instances").insert(
    generateInstances(rhythm, { from: today, to: addDaysTo(today, FILLED_AHEAD) }).map((i) => ({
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
