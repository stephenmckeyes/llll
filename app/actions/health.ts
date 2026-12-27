"use server";

// ---------------------------------------------------------------------------
// Sleep and nutrition behind /levels (migrations 0110 + 0115). Private.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { archiveActivity } from "@/app/actions/activities";
import {
  CHANGE_DAYS,
  addDaysTo,
  foodChanges,
  isClock,
  isFoodAnswers,
  mondayOf,
  sleepChanges,
  type FoodAnswers,
  type FoodCheck,
  type HealthKey,
  type HealthLog,
  type OpenChange,
} from "@/lib/domain/health";
import { generateInstances } from "@/lib/domain/rhythms";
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
  logs: HealthLog[];
  checks: FoodCheck[];
  changes: OpenChange[];
  proteinGoal: number | null;
};

/** Two months of logs and checks (enough to compare before and after a change). */
export async function getHealth(today: string): Promise<HealthData> {
  const { supabase, user } = await authed();
  const from = addDaysTo(today, -60);
  const [logs, checks, changes, profile] = await Promise.all([
    supabase.from("health_logs").select("day, asleep, awake, rested, protein_g").eq("user_id", user.id).gte("day", from).lte("day", today),
    supabase.from("food_checks").select("week, answers").eq("user_id", user.id).gte("week", from).order("week", { ascending: false }),
    supabase.from("health_changes").select("id, area, kind, start_day, end_day").eq("user_id", user.id).eq("closed", false),
    supabase.from("profiles").select("protein_goal_g").eq("id", user.id).maybeSingle(),
  ]);
  for (const r of [logs, checks, changes, profile]) if (r.error) console.error("getHealth:", r.error.message);
  return {
    logs: (logs.data ?? []) as HealthLog[],
    checks: ((checks.data ?? []) as FoodCheck[]).filter((c) => isFoodAnswers(c.answers)),
    changes: (changes.data ?? []) as OpenChange[],
    proteinGoal: (profile.data as { protein_goal_g: number | null } | null)?.protein_goal_g ?? null,
  };
}

/** A day within the last week, in any time zone. */
const validDay = (day: unknown): day is string => {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  return t <= Date.now() + 86400000 && t >= Date.now() - 9 * 86400000;
};

async function save(day: string, values: Partial<HealthLog>): Promise<Result> {
  if (!validDay(day)) return { error: "Pick a day in the last week." };
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("health_logs")
    .upsert({ user_id: user.id, day, ...values }, { onConflict: "user_id,day" });
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** Both times null clears the night. */
export async function saveNight(
  day: string,
  asleep: string | null,
  awake: string | null,
  rested: number | null
): Promise<Result> {
  if (asleep === null && awake === null) return save(day, { asleep, awake, rested: null });
  if (!isClock(asleep) || !isClock(awake) || asleep === awake)
    return { error: "Add when you fell asleep and when you woke up." };
  if (rested !== null && ![1, 2, 3, 4, 5].includes(rested)) return FAILED;
  return save(day, { asleep, awake, rested });
}

export async function saveProtein(day: string, grams: number | null): Promise<Result> {
  if (grams !== null && (!Number.isInteger(grams) || grams < 0 || grams > 500))
    return { error: "Add a number from 0 to 500." };
  return save(day, { protein_g: grams });
}

/** null stops tracking protein (what was logged stays). */
export async function setProteinGoal(grams: number | null): Promise<Result> {
  if (grams !== null && (!Number.isInteger(grams) || grams < 20 || grams > 400))
    return { error: "Add a number from 20 to 400." };
  const { supabase, user } = await authed();
  const { error } = await supabase.from("profiles").update({ protein_goal_g: grams }).eq("id", user.id);
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

export async function saveFoodCheck(today: string, answers: FoodAnswers): Promise<Result> {
  if (!validDay(today)) return FAILED;
  if (!isFoodAnswers(answers)) return { error: "Answer all nine." };
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("food_checks")
    .upsert({ user_id: user.id, week: mondayOf(today), answers }, { onConflict: "user_id,week" });
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** Puts one suggested change on the calendar, daily for two weeks. */
export async function startHealthChange(area: HealthKey, kind: string, today: string): Promise<Result> {
  if (!validDay(today)) return FAILED;
  const { supabase, user } = await authed();
  const data = await getHealth(today);
  if (data.changes.some((c) => c.area === area)) return { error: "Finish the change you're on first." };
  const options =
    area === "sleep" ? sleepChanges(data.logs, today) : data.checks[0] ? foodChanges(data.checks[0].answers) : [];
  const change = options.find((c) => c.kind === kind);
  if (!change) return { error: "That suggestion has changed. Reload the page." };

  const end = addDaysTo(today, CHANGE_DAYS - 1);
  const rhythm = { type: "daily" as const };
  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
      user_id: user.id,
      name: change.name,
      rhythm,
      start_date: today,
      end_date: end,
      scheduled_times: change.time ? [change.time] : [],
    })
    .select("id")
    .single();
  if (error || !activity) return FAILED;
  const { error: e2 } = await supabase.from("activity_instances").insert(
    generateInstances(rhythm, { from: today, to: end }).map((i) => ({
      activity_id: activity.id as string,
      scheduled_for: i.scheduledFor,
      status: "pending" as const,
    }))
  );
  const { error: e3 } = e2
    ? { error: e2 }
    : await supabase
        .from("health_changes")
        .insert({ user_id: user.id, area, kind, start_day: today, end_day: end, activity_id: activity.id });
  if (e3) {
    // Don't leave half of it behind.
    await supabase.from("activities").delete().eq("id", activity.id).eq("user_id", user.id);
    return FAILED;
  }
  revalidatePath("/levels", "layout");
  revalidatePath("/");
  return { ok: true };
}

/** Stop early (takes it off the calendar) or put away a finished one. */
export async function closeHealthChange(id: string): Promise<Result> {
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
