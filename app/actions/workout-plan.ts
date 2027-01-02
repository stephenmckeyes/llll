"use server";

// The workout plan behind /levels/workout (migration 0133), and the one activity that
// shows each day's part of it on the calendar. Private.
// NOTE: "use server" — only async functions may be exported.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { archiveActivity } from "@/app/actions/activities";
import { createMission, type NewMission } from "@/app/actions/missions";
import { firstDays, invalidateBackfillCache } from "@/lib/domain/backfill";
import { WINDOW_DAYS, addDaysTo } from "@/lib/domain/health";
import { parseWorkoutPlan, planOn, planRhythm, type WorkoutPlan } from "@/lib/domain/workout-plan";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };
const FAILED = { error: "Couldn't save that. Try again." };

export type MyWorkoutPlan = {
  plan: WorkoutPlan | null;
  onCalendar: boolean;
  /** Its days in the last two weeks that were marked done or missed. */
  done: { done: number; marked: number };
  /** The last day of it that was done. */
  lastDone: string | null;
};

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}
type Client = Awaited<ReturnType<typeof createClient>>;

/** The plan, and its activity while that's still on the calendar. */
async function read(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from("workout_plans")
    .select("plan, activity_id, activities ( archived_at )")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("workout_plans:", error.message);
  const row = data as unknown as { plan: unknown; activity_id: string | null; activities: { archived_at: string | null } | null } | null;
  return {
    plan: parseWorkoutPlan(row?.plan),
    activityId: row?.activities && !row.activities.archived_at ? row.activity_id : null,
  };
}

export async function getMyWorkoutPlan(today: string): Promise<MyWorkoutPlan> {
  const { supabase, user } = await authed();
  const { plan, activityId } = await read(supabase, user.id);
  if (!activityId) return { plan, onCalendar: false, done: { done: 0, marked: 0 }, lastDone: null };
  const [{ data }, { data: last }] = await Promise.all([
    supabase
      .from("activity_instances")
      .select("status")
      .eq("activity_id", activityId)
      .in("status", ["completed", "missed"])
      .gte("scheduled_for", addDaysTo(today, 1 - WINDOW_DAYS))
      .lte("scheduled_for", today),
    supabase
      .from("activity_instances")
      .select("scheduled_for")
      .eq("activity_id", activityId)
      .eq("status", "completed")
      .order("scheduled_for", { ascending: false })
      .limit(1),
  ]);
  return {
    plan,
    onCalendar: true,
    done: { done: (data ?? []).filter((x) => x.status === "completed").length, marked: data?.length ?? 0 },
    lastDone: (last?.[0]?.scheduled_for as string | undefined) ?? null,
  };
}

const validDay = (day: unknown): day is string =>
  typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && Math.abs(Date.parse(`${day}T00:00:00Z`) - Date.now()) < 3 * 86_400_000;

/** A week starts on a Monday, so the activity can start today; a cycle counts from its first day. */
const startOf = (plan: WorkoutPlan, today: string) => (plan.length === 7 ? today : plan.start);

/** Writes the days from today on, each saying what that day is. */
async function fill(supabase: Client, activityId: string, plan: WorkoutPlan, today: string) {
  const activity = { rhythm: planRhythm(plan), start_date: startOf(plan, today), end_date: null };
  // All the way to the goal at once, so its page can show the whole climb. At most a year.
  const year = addDaysTo(today, 365);
  const goal = plan.grow?.goal?.date ?? "";
  const rows = firstDays(activity, today, goal > year ? year : goal)
    .filter((d) => d >= today)
    .flatMap((d) => {
      const day = planOn(plan, d);
      return day ? [{ activity_id: activityId, scheduled_for: d, status: "pending" as const, tags: [], ...day }] : [];
    });
  return supabase.from("activity_instances").upsert(rows, { onConflict: "activity_id,scheduled_for", ignoreDuplicates: true });
}

export async function saveWorkoutPlan(today: string, input: WorkoutPlan): Promise<Result> {
  if (!validDay(today)) return FAILED;
  const plan = parseWorkoutPlan(input);
  if (!plan) return { error: "Add at least one workout first." };
  const { supabase, user } = await authed();
  const { activityId } = await read(supabase, user.id);
  const { error } = await supabase
    .from("workout_plans")
    .upsert({ user_id: user.id, plan, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return FAILED;
  if (activityId) {
    // What's done stays; what's still to come follows the new plan.
    const r = await Promise.all([
      supabase.from("activities").update({ rhythm: planRhythm(plan), start_date: startOf(plan, today) }).eq("id", activityId).eq("user_id", user.id),
      supabase.from("activity_instances").delete().eq("activity_id", activityId).eq("status", "pending").gte("scheduled_for", today),
    ]);
    const filled = r.some((x) => x.error) ? null : await fill(supabase, activityId, plan, today);
    if (!filled || filled.error) return { error: "The plan is saved, but the calendar isn't up to date. Save it again." };
    invalidateBackfillCache(user.id);
    revalidatePath("/");
  }
  revalidatePath("/levels", "layout");
  return { ok: true };
}

export async function putWorkoutPlanOnCalendar(today: string): Promise<Result> {
  if (!validDay(today)) return FAILED;
  const { supabase, user } = await authed();
  const { plan, activityId } = await read(supabase, user.id);
  if (!plan) return FAILED;
  if (activityId) return { ok: true };
  const { data: activity, error } = await supabase
    .from("activities")
    .insert({ user_id: user.id, name: "Workout plan", rhythm: planRhythm(plan), start_date: startOf(plan, today), scheduled_times: [], track_on_grid: true })
    .select("id")
    .single();
  if (error || !activity) return FAILED;
  const id = activity.id as string;
  const filled = await fill(supabase, id, plan, today);
  const linked = filled.error
    ? filled
    : await supabase.from("workout_plans").update({ activity_id: id }).eq("user_id", user.id);
  if (linked.error) {
    // Don't leave half of it behind.
    await supabase.from("activities").delete().eq("id", id).eq("user_id", user.id);
    return FAILED;
  }
  invalidateBackfillCache(user.id);
  revalidatePath("/levels", "layout");
  revalidatePath("/");
  return { ok: true };
}

/** What a guided plan is for: a goal they already have (`replace` = its weekly activities the plan
 *  takes over, which go to Archived), or a new one. */
export type PlanGoal = { id: string; replace: string[] } | Omit<NewMission, "items" | "counting" | "start" | "finish" | "legFrom">;

/** The guide's last button: the plan, on the calendar, and the goal it's for. */
export async function startWorkoutPlan(today: string, input: WorkoutPlan, goal: PlanGoal | null): Promise<Result> {
  for (const step of [() => saveWorkoutPlan(today, input), () => putWorkoutPlanOnCalendar(today)]) {
    const r = await step();
    if ("error" in r) return r;
  }
  if (!goal) return { ok: true };
  const { supabase, user } = await authed();
  const { activityId } = await read(supabase, user.id);
  const half = { error: "The plan is saved, but it isn't tied to your goal yet. Try again." };
  if (!activityId) return half;
  if (!("id" in goal)) {
    const r = await createMission({ ...goal, start: today, items: [], counting: [activityId] });
    return "error" in r ? r : { ok: true };
  }
  const ids = z.object({ id: z.string().uuid(), replace: z.array(z.string().uuid()).max(20) }).safeParse(goal);
  if (!ids.success) return half;
  const { data: mine } = await supabase.from("missions").select("id").eq("id", ids.data.id).eq("user_id", user.id).maybeSingle();
  if (!mine) return half;
  const { error } = await supabase.from("activities").update({ mission_id: mine.id }).eq("id", activityId).eq("user_id", user.id);
  if (error) return half;
  const { data: old } = await supabase
    .from("activities")
    .select("id")
    .eq("user_id", user.id)
    .eq("mission_id", mine.id)
    .is("archived_at", null)
    .neq("id", activityId)
    .in("id", ids.data.replace);
  for (const a of old ?? []) await archiveActivity(a.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The goal it's for is on another day now: it builds up to that one instead. */
export async function movePlanGoal(today: string, goalId: string, date: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { plan, activityId } = await read(supabase, user.id);
  if (!activityId || !plan?.grow?.goal || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: true };
  const { data: tied } = await supabase.from("activities").select("id").eq("id", activityId).eq("user_id", user.id).eq("mission_id", goalId).maybeSingle();
  if (!tied) return { ok: true };
  return saveWorkoutPlan(today, { ...plan, grow: { ...plan.grow, goal: { ...plan.grow.goal, date } } });
}

/** Off the calendar; what was marked stays in the history. */
export async function takeWorkoutPlanOff(): Promise<Result> {
  const { supabase, user } = await authed();
  const { activityId } = await read(supabase, user.id);
  if (activityId) {
    const { count, error } = await supabase
      .from("activity_instances")
      .select("id", { count: "exact", head: true })
      .eq("activity_id", activityId)
      .in("status", ["completed", "missed"]);
    // Nothing to keep if none of it was ever marked.
    if (!error && count === 0) await supabase.from("activities").delete().eq("id", activityId).eq("user_id", user.id);
    else await archiveActivity(activityId);
  }
  const { error } = await supabase.from("workout_plans").update({ activity_id: null }).eq("user_id", user.id);
  if (error) return FAILED;
  revalidatePath("/levels", "layout");
  return { ok: true };
}
