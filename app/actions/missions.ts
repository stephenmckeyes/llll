"use server";

// ---------------------------------------------------------------------------
// Missions (migration 0134): what someone is getting ready for, and the
// activities they do for it. The rules are in lib/domain/mission.ts.
//
// The long days are written once, up to the date, each with its own distance.
// Moving the date lays the ones still to come out again.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { archiveActivity, completeInstance, unlabelInstance } from "@/app/actions/activities";
import { getAdventureCatalog } from "@/app/actions/adventures";
import { getSocialOverview } from "@/app/actions/friends";
import { getMyLevelResults } from "@/app/actions/levels";
import { getTerrainBundle } from "@/app/actions/terrain";
import { letGoOfPlanGoal, movePlanGoal } from "@/app/actions/workout-plan";
import { easeBack, goalsOf } from "@/lib/domain/workout-growth";
import { parseWorkoutPlan } from "@/lib/domain/workout-plan";
import { adventureWorkout } from "@/app/adventures/adventure-workout";
import { asRun } from "@/lib/domain/good-run";
import { adventureCalendarNotes, adventureEndDate } from "@/lib/domain/adventures";
import { firstDays, invalidateBackfillCache } from "@/lib/domain/backfill";
import { parseEntrySchema, type WorkoutPlan } from "@/lib/domain/entries";
import { biggestDay } from "@/lib/domain/levels";
import {
  addDays,
  byWeek,
  daysBetween,
  firstOf,
  goalDay,
  isEndurance,
  legSize,
  longDayRow,
  longDays,
  MISSION_KINDS,
  nextStep,
  onDays,
  outingWorkout,
  parseMissionPlan,
  TRI_LEGS,
  triWorkout,
  type MissionPlan,
  type NextStep,
  type Size,
} from "@/lib/domain/mission";
import { roadCandidate, roadTo } from "@/lib/domain/road";
import { TRI_KEYS } from "@/lib/domain/races";
import { besideName, finishNotes } from "@/lib/domain/finish-line";
import { frequencyPeriodEnd } from "@/lib/domain/frequency-period";
import { plannedFrom } from "@/lib/domain/day-hours";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { weekOf } from "@/lib/domain/week";
import type { CardioType } from "@/lib/domain/cardio";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import { dayOfWeekSchema, type DayOfWeek, type Rhythm } from "@/lib/validators/rhythm";
import type { DayInstance } from "@/app/_components/day-list";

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
type Db = Awaited<ReturnType<typeof authed>>["supabase"];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const sizeSchema = z.object({ distanceM: z.number().min(0).max(1_000_000), climbM: z.number().min(0).max(20_000) });
const newMission = z.object({
  name: z.string().trim().min(1).max(120),
  /** How they'll know they did it, when the name doesn't say. */
  finish: z.string().trim().max(80).nullable().default(null),
  adventureId: z.string().uuid().nullable(),
  kind: z.enum(MISSION_KINDS),
  size: sizeSchema.nullable(),
  from: sizeSchema.nullable(),
  /** A triathlon: which one, and the longest of each part they've done. */
  tri: z.enum(TRI_KEYS).nullable().default(null),
  legFrom: z.partialRecord(z.enum(TRI_LEGS), sizeSchema.nullable()).default({}),
  target: day.nullable(),
  unit: z.enum(["km", "mi"]),
  /** The first day anything can land on. */
  start: day,
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        notes: z.string().trim().max(500).default(""),
        days: z.array(dayOfWeekSchema).max(7),
        long: z.boolean(),
        leg: z.enum(TRI_LEGS).optional(),
      })
    )
    .max(10),
  /** Activities they already had that count toward it. */
  counting: z.array(z.string().uuid()).max(30),
});
export type NewMission = z.input<typeof newMission>;

type NewRow = { id?: string; activity_id: string; scheduled_for: string; status: "pending"; tags: string[]; notes?: string; workout?: WorkoutPlan };
/** Everything at once needs the same columns in every row. */
const even = (rows: NewRow[]) => rows.map((r) => ({ id: crypto.randomUUID(), notes: null, workout: null, ...r }));
/** Every day when it's all seven. */
const onThese = (days: DayOfWeek[]): Rhythm => (days.length === 7 ? { type: "daily" } : { type: "weekdays", days });
const ALL_DAYS: DayOfWeek[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** The adventure, and easier ones on the way to it. */
async function withRoad(adventureId: string, today: string) {
  const [catalog, terrain, results] = await Promise.all([getAdventureCatalog(), getTerrainBundle(), getMyLevelResults()]);
  const all = catalog.adventures
    .filter((a) => a.status === "approved")
    .map((a) => roadCandidate(a, terrain.byAdventure[a.id]?.terrain));
  const goal = all.find((c) => c.id === adventureId);
  if (!goal) return null;
  return {
    adventure: catalog.adventures.find((a) => a.id === adventureId)!,
    steps: roadTo(goal, all, { effort: biggestDay(results, today), terrain: terrain.done }).steps,
  };
}

/** What's first on the calendar, to say when and where. */
export type FirstUp = { id: string; activityId: string; name: string; date: string };

export async function createMission(input: NewMission): Promise<{ error: string } | { id: string; first: FirstUp[] }> {
  const parsed = newMission.safeParse(input);
  if (!parsed.success) return { error: "Give it a name, and check the date." };
  const m = parsed.data;
  if (m.target && (m.target <= m.start || daysBetween(m.start, m.target) > 3650)) return { error: "Pick a date that's still to come." };
  const { supabase, user } = await authed();

  const found = m.adventureId ? await withRoad(m.adventureId, m.start) : null;
  const adv = found?.adventure ?? null;
  if (m.adventureId && !adv) return { error: "That adventure isn't there any more." };

  const missionId = crypto.randomUUID();
  const activities: Array<Record<string, unknown> & { id: string }> = [];
  const rows: NewRow[] = [];
  const plan: MissionPlan = { kind: m.kind, size: m.size, from: m.from, longId: null, dayId: null, unit: m.unit, tri: m.tri, legs: [], finish: m.finish || null };
  const lastDay = m.target ? addDays(m.target, -1) : null;
  const base = { user_id: user.id, mission_id: missionId, scheduled_times: [] };

  for (const item of m.items) {
    const id = crypto.randomUUID();
    const grows: { kind: CardioType; size: Size; from: Size | null } | null =
      item.leg && m.tri
        ? { kind: item.leg, size: legSize(m.tri, item.leg), from: m.legFrom[item.leg] ?? null }
        : m.size && isEndurance(m.kind)
          ? { kind: m.kind, size: m.size, from: m.from }
          : null;
    if (item.long && m.target && grows && item.days.length > 0) {
      const { kind } = grows;
      const first = firstOf(m.start, item.days);
      const days = onDays(longDays(kind, grows.size, grows.from, first, m.target), item.days, m.target);
      if (days.length === 0) continue;
      const written = days.map((d) => longDayRow(kind, d, m.unit, item.notes));
      if (item.leg) plan.legs.push({ id, kind: item.leg, from: grows.from });
      else plan.longId = id;
      activities.push({
        ...base,
        id,
        name: item.name,
        notes: item.notes || null,
        rhythm: onThese(item.days),
        start_date: first,
        end_date: days[days.length - 1].date,
        track_on_grid: true,
        entry_kind: "workout",
        entry_schema: written[0].workout,
      });
      rows.push(...written.map((w) => ({ ...w, activity_id: id, status: "pending" as const, tags: [] })));
      continue;
    }
    const once = item.days.length === 0;
    const start_date = once ? addDays(m.start, 1) : m.start;
    const rhythm: Rhythm = once ? { type: "single" } : onThese(item.days);
    const end_date = once ? start_date : lastDay;
    activities.push({
      ...base,
      id,
      name: item.name,
      notes: item.notes || null,
      rhythm,
      start_date,
      end_date,
      track_on_grid: !once,
      entry_kind: null,
      entry_schema: null,
    });
    rows.push(...firstDays({ rhythm, start_date, end_date }, m.start).map((d) => ({ activity_id: id, scheduled_for: d, status: "pending" as const, tags: [] })));
  }

  // The day itself.
  if (m.target) {
    const id = crypto.randomUUID();
    plan.dayId = id;
    const end = (adv && adventureEndDate(m.target, adv.estDurationMinutes)) ?? m.target;
    const finish = besideName(m.name, plan.finish);
    const { name } = goalDay({ ...m, finish, adventure: adv !== null });
    const workout = m.tri
      ? triWorkout(m.tri, m.unit)
      : // A race can have several distances: theirs is the one they picked.
        adv && adv.races.length === 0
        ? adventureWorkout(m.kind === "run" && adv.category === "hike" ? asRun(adv) : adv, m.unit)
        : m.size && isEndurance(m.kind)
          ? outingWorkout(m.kind, m.size, m.unit)
          : undefined;
    activities.push({
      ...base,
      id,
      name,
      notes: finishNotes(besideName(name, finish), adv && adventureCalendarNotes(adv)),
      rhythm: { type: "single" } satisfies Rhythm,
      start_date: m.target,
      end_date: end,
      track_on_grid: false,
      entry_kind: workout ? "workout" : null,
      entry_schema: workout ?? null,
      ...(adv ? { adventure_id: adv.id } : {}),
    });
    for (let d = m.target; d <= end; d = addDays(d, 1)) rows.push({ activity_id: id, scheduled_for: d, status: "pending", tags: [] });
  }

  const all = even(rows);
  const soonest = all.filter((r) => r.activity_id !== plan.dayId).reduce((a, r) => (a && a <= r.scheduled_for ? a : r.scheduled_for), "");
  const nameOf = new Map(activities.map((a) => [a.id, String(a.name)]));
  const first = all
    .filter((r) => r.activity_id !== plan.dayId && r.scheduled_for === soonest)
    .slice(0, 3)
    .map((r) => ({ id: r.id, activityId: r.activity_id, name: nameOf.get(r.activity_id)!, date: r.scheduled_for }));
  const { error } = await supabase.from("missions").insert({
    id: missionId,
    user_id: user.id,
    name: m.name,
    adventure_id: adv?.id ?? null,
    target_date: m.target,
    plan,
    steps: found?.steps ?? [],
  });
  if (error) return FAILED;
  const undo = async () => {
    await supabase.from("activities").delete().eq("mission_id", missionId).in("id", activities.map((a) => a.id));
    await supabase.from("missions").delete().eq("id", missionId);
    return FAILED;
  };
  if (activities.length > 0) {
    // Every row carries the same columns, or the missing ones would be sent as empty.
    const withLink = activities.map((a) => ({ adventure_id: null, ...a }));
    if ((await supabase.from("activities").insert(withLink)).error) return undo();
    for (let i = 0; i < all.length; i += 500)
      if ((await supabase.from("activity_instances").insert(all.slice(i, i + 500))).error) return undo();
  }
  if (m.counting.length > 0) await supabase.from("activities").update({ mission_id: missionId }).eq("user_id", user.id).in("id", m.counting);
  if (adv) await supabase.from("adventure_picks").update({ answer: "added" }).eq("user_id", user.id).eq("adventure_id", adv.id);
  invalidateBackfillCache(user.id);
  revalidatePath("/");
  revalidatePath("/adventures");
  return { id: missionId, first };
}

export type MissionDay = { date: string; share: number; done: boolean; missed: boolean };
export type MissionView = {
  id: string;
  name: string;
  adventureId: string | null;
  targetDate: string | null;
  doneOn: string | null;
  plan: MissionPlan | null;
  /** How they'll know they did it, when the name doesn't say. */
  finish: string | null;
  /** They can say it, or say it better: nothing else is worked out from it. */
  ownFinish: boolean;
  /** The long days, one a week, oldest first. */
  long: MissionDay[];
  /** What there is to do for it today, done or not; or the next day that has something. */
  now: { date: string; items: DayInstance[] } | null;
  activities: Array<{ id: string; name: string; often: string; done: number; total: number }>;
  road: Array<{ id: string; name: string; done: boolean }>;
  people: Array<{ id: string; name: string }>;
  next: NextStep;
};

type MissionRow = {
  id: string;
  name: string;
  adventure_id: string | null;
  target_date: string | null;
  plan: unknown;
  steps: string[] | null;
  done_on: string | null;
};

/** Each week's longest day, when a week has more than one. */
function longest<T extends { date: string; share: number }>(days: T[]): T[] {
  const best = new Map<string, T>();
  for (const d of days) {
    const week = weekOf(d.date)[0];
    const b = best.get(week);
    if (!b || d.share > b.share) best.set(week, d);
  }
  return days.filter((d) => best.get(weekOf(d.date)[0]) === d);
}

/** Everything the Mission page shows, oldest mission first. */
export async function getMyMissions(today: string): Promise<MissionView[]> {
  const { supabase, user } = await authed();
  const { data } = await supabase
    .from("missions")
    .select("id, name, adventure_id, target_date, plan, steps, done_on")
    .eq("user_id", user.id)
    .is("archived_at", null)
    .order("created_at")
    .order("id");
  const missions = ((data ?? []) as MissionRow[]).map((m) => ({ ...m, plan: parseMissionPlan(m.plan) }));
  if (missions.length === 0) return [];
  const ids = missions.map((m) => m.id);
  const [from, to] = weekOf(today);
  const { data: trains } = await supabase.from("workout_plans").select("activity_id, plan").eq("user_id", user.id).maybeSingle();
  const trained = parseWorkoutPlan(trains?.plan);
  const { data: actRows } = await supabase
    .from("activities")
    .select(`${ROW_COLUMNS}, mission_id`)
    .eq("user_id", user.id)
    .or([`mission_id.in.(${ids.join(",")})`, ...(trains?.activity_id ? [`id.eq.${trains.activity_id}`] : [])].join(","))
    .is("archived_at", null)
    .order("created_at")
    .order("id");
  const activities = (actRows ?? []) as unknown as Array<DayInstance["activity"] & { mission_id: string | null }>;
  const actIds = activities.map((a) => a.id);
  // A workout plan for a goal has its long days in it, next to everything else.
  const training = activities.find((a) => a.id === trains?.activity_id);
  // One plan can be for several goals at once.
  const trainsFor = (id: string) => training !== undefined && (training.mission_id === id || Boolean(trained?.grow && goalsOf(trained.grow).some((g) => g.id === id)));
  const isFor = (a: { id: string; mission_id: string | null } | undefined, id: string) => a !== undefined && (a.mission_id === id || (a.id === training?.id && trainsFor(id)));
  const longIdOf = (m: { id: string; plan: MissionPlan | null }) => (trainsFor(m.id) ? training!.id : m.plan?.longId);
  const longIds = missions.flatMap((m) => longIdOf(m) ?? []);
  const goalIds = missions.flatMap((m) => m.adventure_id ?? []);
  const stepIds = [...new Set(missions.flatMap((m) => m.steps ?? []))];

  const [soon, weekRes, longRes, doneRes, dayRes, shareRes, roadRes, roadDoneRes, inviteRes, social] = await Promise.all([
    readSoon(supabase, activities, today),
    supabase.from("activity_instances").select("activity_id, status").in("activity_id", actIds).gte("scheduled_for", from).lte("scheduled_for", to),
    allRows((a, z) =>
      supabase
        .from("activity_instances")
        .select("activity_id, scheduled_for, status, workout")
        .in("activity_id", longIds)
        .order("scheduled_for")
        .order("id")
        .range(a, z)
    ),
    Promise.all(
      missions.map((m) =>
        supabase
          .from("activity_instances")
          .select("id", { count: "exact", head: true })
          .in("activity_id", activities.filter((a) => isFor(a, m.id)).map((a) => a.id))
          .eq("status", "completed")
      )
    ),
    supabase.from("activity_instances").select("activity_id, scheduled_for").in("activity_id", missions.flatMap((m) => m.plan?.dayId ?? [])).eq("status", "completed"),
    supabase.from("activity_shares").select("activity_id, shared_with_id").eq("owner_id", user.id).in("activity_id", actIds),
    supabase.from("adventures").select("id, name").in("id", stepIds),
    supabase.from("adventure_completions").select("adventure_id").in("adventure_id", stepIds),
    supabase.from("invitations").select("adventure_id").eq("host_user_id", user.id).in("adventure_id", goalIds),
    getSocialOverview(),
  ]);

  const week = (weekRes.data ?? []) as Array<{ activity_id: string; status: string }>;
  const long = (longRes.data ?? []) as Array<{ activity_id: string; scheduled_for: string; status: string; workout: unknown }>;
  const lastDone = long.filter((l) => l.activity_id === training?.id && l.status === "completed").at(-1)?.scheduled_for ?? null;
  const wasAway = Boolean(trained?.grow && easeBack(trained.grow, trained.sessions, lastDone, today));
  const names = new Map(((roadRes.data ?? []) as Array<{ id: string; name: string }>).map((a) => [a.id, a.name]));
  const stepsDone = new Set((roadDoneRes.data ?? []).map((r) => r.adventure_id as string));
  const invited = new Set((inviteRes.data ?? []).map((r) => r.adventure_id as string));
  const nameOf = new Map(social.map((s) => [s.otherId, s.otherDisplayName || s.otherUsername || "A friend"]));
  const dayDone = new Map((dayRes.data ?? []).map((r) => [r.activity_id as string, r.scheduled_for as string]));

  return missions.map((m, i) => {
    const mine = activities.filter((a) => isFor(a, m.id) && a.id !== m.plan?.dayId);
    const shared = new Set(
      (shareRes.data ?? []).filter((s) => mine.some((a) => a.id === s.activity_id)).map((s) => s.shared_with_id as string)
    );
    const road = (m.steps ?? []).flatMap((id) => (names.has(id) ? [{ id, name: names.get(id)!, done: stepsDone.has(id) }] : []));
    const goalKm = m.plan?.size?.distanceM ?? 0;
    const doneOn = m.done_on ?? (m.plan?.dayId ? (dayDone.get(m.plan.dayId) ?? null) : null);
    return {
      id: m.id,
      name: m.name,
      adventureId: m.adventure_id,
      targetDate: m.target_date,
      doneOn,
      plan: m.plan,
      finish: besideName(m.name, m.plan?.finish),
      ownFinish: ownFinish(m),
      now: nowFor(soon.filter((r) => isFor(activities.find((a) => a.id === r.activity.id), m.id)), today),
      long: byWeek(longest(long
        .filter((l) => l.activity_id === longIdOf(m))
        .flatMap((l) => {
          const w = parseEntrySchema("workout", l.workout);
          const x = w.ok ? (w.value as WorkoutPlan).exercises[0] : undefined;
          const far = x && (x.type === m.plan?.kind || l.activity_id !== training?.id) ? (x.distanceM ?? 0) : 0;
          return goalKm && far && !(m.target_date && l.scheduled_for >= m.target_date) ? [{ date: l.scheduled_for, share: far / goalKm, done: l.status === "completed", missed: l.status === "missed" }] : [];
        }))),
      activities: mine.map((a) => {
        const w = week.filter((r) => r.activity_id === a.id);
        return { id: a.id, name: a.name, often: summarizeRhythm(a.rhythm), done: w.filter((r) => r.status === "completed").length, total: w.length };
      }),
      road,
      people: [...shared].flatMap((id) => (nameOf.has(id) ? [{ id, name: nameOf.get(id)! }] : [])),
      next: nextStep({
        targetDate: m.target_date,
        today,
        weekly: mine.length,
        everDone: doneRes[i].count ?? 0,
        withFriends: shared.size,
        road: road.find((s) => !s.done)?.id ?? null,
        adventure: m.adventure_id !== null,
        invited: m.adventure_id !== null && invited.has(m.adventure_id),
        away: trainsFor(m.id) && wasAway,
      }),
    };
  });
}

const ROW_COLUMNS =
  "id, name, notes, place, rhythm, priority, scheduled_times, scheduled_end_times, default_skill_tags, start_date, end_date, archived_at, reminders, track_on_grid, auto_archive, entry_kind";

/** Today's and the next two weeks' rows, in the shape the Day view draws. */
async function readSoon(supabase: Db, activities: Array<DayInstance["activity"]>, today: string): Promise<DayInstance[]> {
  if (activities.length === 0) return [];
  const byId = new Map(activities.map((a) => [a.id, a]));
  const often = activities.filter((a) => a.rhythm.type === "frequency").map((a) => a.id);
  const columns =
    "id, activity_id, scheduled_for, status, tags, name, notes, place, priority, comment, planned_on, planned_time, planned_end_time, own_workout:workout->>unit, completion_instances ( completions ( deleted_at ) )";
  const [days, periods] = await Promise.all([
    supabase
      .from("activity_instances")
      .select(columns)
      .in("activity_id", [...byId.keys()])
      .gte("scheduled_for", today)
      .lte("scheduled_for", addDays(today, 14))
      .order("scheduled_for")
      .order("id")
      .limit(400),
    // "3 times a week" sits on the first day of its week or month.
    often.length > 0
      ? supabase.from("activity_instances").select(columns).in("activity_id", often).eq("status", "pending").gte("scheduled_for", addDays(today, -31)).lt("scheduled_for", today)
      : null,
  ]);
  type Row = {
    id: string;
    activity_id: string;
    scheduled_for: string;
    status: string;
    tags: string[] | null;
    name: string | null;
    notes: string | null;
    place: string | null;
    priority: number | null;
    comment: string | null;
    planned_on: string | null;
    planned_time: string | null;
    planned_end_time: string | null;
    own_workout: string | null;
    completion_instances: Array<{ completions: { deleted_at: string | null } | null }> | null;
  };
  const rows = [...(days.data ?? []), ...(periods?.data ?? [])] as unknown as Row[];
  return rows.flatMap((r): DayInstance[] => {
    const activity = byId.get(r.activity_id);
    if (!activity) return [];
    if (activity.rhythm.type === "frequency" && frequencyPeriodEnd(r.scheduled_for, activity.rhythm) < today) return [];
    return [
      {
        id: r.id,
        scheduled_for: r.scheduled_for,
        status: r.status === "completed" || r.status === "missed" ? r.status : "pending",
        completionCount: (r.completion_instances ?? []).filter((c) => c.completions && !c.completions.deleted_at).length,
        tags: r.tags ?? [],
        overrideName: r.name,
        overrideNotes: r.notes,
        overridePriority: r.priority,
        overridePlace: r.place,
        comment: r.comment,
        planned: plannedFrom(r),
        activity: r.own_workout ? { ...activity, entry_kind: "workout" } : activity,
      },
    ];
  });
}

/** Today's, or the first day that has something. */
function nowFor(rows: DayInstance[], today: string): MissionView["now"] {
  const on = (r: DayInstance) => (r.scheduled_for < today ? today : r.scheduled_for);
  const date = rows.some((r) => on(r) === today) ? today : rows.find((r) => r.status === "pending")?.scheduled_for;
  return date ? { date, items: rows.filter((r) => on(r) === date) } : null;
}

async function readOne(supabase: Db, userId: string, id: string) {
  const { data } = await supabase
    .from("missions")
    .select("id, name, adventure_id, target_date, plan, done_on")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return data ? { ...(data as { id: string; name: string; adventure_id: string | null; target_date: string | null; done_on: string | null }), plan: parseMissionPlan(data.plan) } : null;
}

function refresh(userId: string) {
  invalidateBackfillCache(userId);
  revalidatePath("/");
  revalidatePath("/mission");
  revalidatePath("/adventures");
}

/** Another day for it. What's done stays; the long days still to come are laid out again. */
export async function moveMission(id: string, target: string, start: string): Promise<Result> {
  const { supabase, user } = await authed();
  if (!day.safeParse(target).success || !day.safeParse(start).success || target <= start) return { error: "Pick a date that's still to come." };
  const m = await readOne(supabase, user.id, id);
  if (!m) return FAILED;
  const { plan } = m;
  const { data: acts } = await supabase.from("activities").select("id, rhythm, end_date").eq("mission_id", id).eq("user_id", user.id).is("archived_at", null);
  const jobs: PromiseLike<{ error: unknown }>[] = [supabase.from("missions").update({ target_date: target }).eq("id", id)];

  for (const a of (acts ?? []) as Array<{ id: string; rhythm: Rhythm; end_date: string | null }>) {
    if (a.rhythm.type === "single" || a.id === plan?.longId || plan?.legs.some((l) => l.id === a.id)) continue;
    // Only the ones that were to end with it: something they had before keeps its own end.
    if (!m.target_date || a.end_date !== addDays(m.target_date, -1)) continue;
    const end_date = addDays(target, -1);
    jobs.push(supabase.from("activities").update({ end_date }).eq("id", a.id));
    jobs.push(supabase.from("activity_instances").delete().eq("activity_id", a.id).eq("status", "pending").gt("scheduled_for", end_date));
  }

  if (plan && !plan.dayId) {
    const dayId = crypto.randomUUID();
    const finish = besideName(m.name, plan.finish);
    const { name } = goalDay({ name: m.name, finish, adventure: m.adventure_id !== null, kind: plan.kind, size: plan.size, tri: plan.tri });
    const workout = plan.tri
      ? triWorkout(plan.tri, plan.unit)
      : plan.size && isEndurance(plan.kind)
        ? outingWorkout(plan.kind, plan.size, plan.unit)
        : null;
    const made = await supabase.from("activities").insert({
      id: dayId,
      user_id: user.id,
      mission_id: id,
      adventure_id: m.adventure_id,
      name,
      notes: finishNotes(besideName(name, finish), null),
      rhythm: { type: "single" },
      start_date: target,
      end_date: target,
      scheduled_times: [],
      track_on_grid: false,
      entry_kind: workout && "workout",
      entry_schema: workout,
    });
    if (made.error) return FAILED;
    jobs.push(supabase.from("activity_instances").insert({ activity_id: dayId, scheduled_for: target, status: "pending", tags: [] }));
    jobs.push(supabase.from("missions").update({ plan: { ...plan, dayId } }).eq("id", id));
  } else if (plan?.dayId) {
    const { data: old } = await supabase.from("activities").select("start_date, end_date").eq("id", plan.dayId).maybeSingle();
    if (old) {
      const end = addDays(target, daysBetween(old.start_date, old.end_date ?? old.start_date));
      const rows: NewRow[] = [];
      for (let d = target; d <= end; d = addDays(d, 1)) rows.push({ activity_id: plan.dayId, scheduled_for: d, status: "pending", tags: [] });
      const gone = await supabase.from("activity_instances").delete().eq("activity_id", plan.dayId).in("status", ["pending", "missed"]);
      if (gone.error) return FAILED;
      jobs.push(supabase.from("activities").update({ start_date: target, end_date: end }).eq("id", plan.dayId));
      jobs.push(supabase.from("activity_instances").upsert(even(rows), { onConflict: "activity_id,scheduled_for", ignoreDuplicates: true }));
    }
  }

  // Whatever grows: one long day, or a triathlon's three.
  const grows: Array<{ id: string; kind: CardioType; size: Size; from: Size | null }> = [
    ...(plan?.longId && plan.size && isEndurance(plan.kind) ? [{ id: plan.longId, kind: plan.kind, size: plan.size, from: plan.from }] : []),
    ...(plan?.tri ? plan.legs.map((l) => ({ id: l.id, kind: l.kind, size: legSize(plan.tri!, l.kind), from: l.from })) : []),
  ];
  for (const g of grows) {
    const rhythm = (acts ?? []).find((a) => a.id === g.id)?.rhythm as Rhythm | undefined;
    const picked = rhythm?.type === "daily" ? ALL_DAYS : rhythm?.type === "weekdays" ? rhythm.days : null;
    if (!plan || !picked) continue;
    const { data: past } = await supabase
      .from("activity_instances")
      .select("workout, scheduled_for")
      .eq("activity_id", g.id)
      .eq("status", "completed");
    const reached = (past ?? []).flatMap((p): Size[] => {
      const w = parseEntrySchema("workout", p.workout);
      const x = w.ok ? (w.value as WorkoutPlan).exercises[0] : null;
      return x?.distanceM ? [{ distanceM: x.distanceM, climbM: x.climbM ?? 0 }] : [];
    });
    const from = reached.reduce<Size | null>((a, b) => (!a || b.distanceM > a.distanceM ? b : a), g.from);
    const { data: act } = await supabase.from("activities").select("notes").eq("id", g.id).maybeSingle();
    const days = onDays(longDays(g.kind, g.size, from, firstOf(start, picked), target), picked, target);
    const gone = await supabase.from("activity_instances").delete().eq("activity_id", g.id).eq("status", "pending").gte("scheduled_for", start);
    if (gone.error) return FAILED;
    if (days.length > 0) {
      const rows = days.map((d) => ({ ...longDayRow(g.kind, d, plan.unit, act?.notes ?? ""), activity_id: g.id, status: "pending" as const, tags: [] }));
      jobs.push(supabase.from("activity_instances").upsert(rows, { onConflict: "activity_id,scheduled_for", ignoreDuplicates: true }));
      jobs.push(supabase.from("activities").update({ end_date: days[days.length - 1].date }).eq("id", g.id));
    }
  }
  const failed = (await Promise.all(jobs)).some((r) => r.error);
  const moved = await movePlanGoal(start, id, target);
  refresh(user.id);
  return failed || "error" in moved ? { error: "Part of that didn't save. Try the date again." } : { ok: true };
}

/** A 5K or an adventure is its own finish line: the week is built on it. */
const ownFinish = (m: { name: string; adventure_id: string | null; plan: MissionPlan | null }) =>
  m.plan !== null && !m.adventure_id && !m.plan.size && !m.plan.tri && (!m.plan.finish || besideName(m.name, m.plan.finish) !== null);

/** How they'll know they did it, in their own words. Empty = they'll just keep at it. */
export async function setFinishLine(id: string, finish: string): Promise<Result> {
  const { supabase, user } = await authed();
  const said = z.string().trim().max(80).safeParse(finish);
  if (!said.success) return { error: "Keep it under 80 letters." };
  const m = await readOne(supabase, user.id, id);
  if (!m?.plan || !ownFinish(m)) return FAILED;
  const plan: MissionPlan = { ...m.plan, finish: said.data || null };
  if ((await supabase.from("missions").update({ plan }).eq("id", id).eq("user_id", user.id)).error) return FAILED;
  if (plan.dayId) {
    const { data: act } = await supabase.from("activities").select("notes").eq("id", plan.dayId).maybeSingle();
    if (act) await supabase.from("activities").update({ notes: finishNotes(plan.finish, act.notes) }).eq("id", plan.dayId).eq("user_id", user.id);
  }
  refresh(user.id);
  return { ok: true };
}

/** Did it, or not after all (null). The day itself on the calendar follows, which also
 *  logs the outing when it's an adventure. */
export async function finishMission(id: string, on: string | null): Promise<Result> {
  const { supabase, user } = await authed();
  if (on !== null && !day.safeParse(on).success) return FAILED;
  const m = await readOne(supabase, user.id, id);
  if (!m) return FAILED;
  const { error } = await supabase.from("missions").update({ done_on: on }).eq("id", id).eq("user_id", user.id);
  if (error) return FAILED;
  if (m.plan?.dayId) {
    const { data } = await supabase.from("activity_instances").select("id, scheduled_for, status").eq("activity_id", m.plan.dayId).order("scheduled_for");
    const days = (data ?? []) as Array<{ id: string; scheduled_for: string; status: string }>;
    if (on === null) {
      for (const d of days.filter((x) => x.status === "completed")) await unlabelInstance(d.id);
      // It was moved to the day it was done; back to the day it's planned for.
      const [first] = days;
      if (first && m.target_date && first.scheduled_for < m.target_date) {
        await supabase.from("activity_instances").update({ scheduled_for: m.target_date }).eq("id", first.id);
        await supabase.from("activities").update({ start_date: m.target_date, end_date: m.target_date }).eq("id", m.plan.dayId);
      }
    } else if (days.length > 0 && days.every((d) => d.status !== "completed")) {
      const [first, ...rest] = days;
      // Done before the date: it happened that day, and the rest of the trip isn't still to come.
      if (first.scheduled_for > on) {
        await supabase.from("activity_instances").delete().in("id", rest.map((d) => d.id));
        await supabase.from("activity_instances").update({ scheduled_for: on }).eq("id", first.id);
        await supabase.from("activities").update({ start_date: on, end_date: on }).eq("id", m.plan.dayId);
        rest.length = 0;
      }
      for (const d of [first, ...rest]) await completeInstance(d.id);
    }
  }
  refresh(user.id);
  return { ok: true };
}

/** Off the Mission page. `stop` also takes what was planned for it off the calendar;
 *  what's done stays in Total View either way, and so do activities they had before. */
export async function closeMission(id: string, stop: boolean): Promise<Result> {
  const { supabase, user } = await authed();
  const m = await readOne(supabase, user.id, id);
  if (!m) return FAILED;
  const { error } = await supabase.from("missions").update({ archived_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
  if (error) return FAILED;
  // A workout plan that's for other goals too isn't this one's to stop.
  await letGoOfPlanGoal(id, stop);
  const { data: made } = await supabase
    .from("activities")
    .select("id, created_at, missions!inner ( created_at )")
    .eq("mission_id", id)
    .eq("user_id", user.id)
    .is("archived_at", null);
  const rows = (made ?? []) as unknown as Array<{ id: string; created_at: string; missions: { created_at: string } }>;
  // Made with the mission or after it, so not something they already had.
  const own = rows.filter((a) => Date.parse(a.created_at) >= Date.parse(a.missions.created_at) - 1000);
  for (const a of own) if (stop || (a.id === m.plan?.dayId && !m.done_on)) await archiveActivity(a.id);
  refresh(user.id);
  return { ok: true };
}

/** One more thing to do for it each week. */
export async function addToMission(id: string, item: { name: string; days: string[] }, start: string): Promise<Result> {
  const { supabase, user } = await authed();
  const p = z.object({ name: z.string().trim().min(1).max(120), days: z.array(dayOfWeekSchema).min(1).max(7) }).safeParse(item);
  if (!p.success || !day.safeParse(start).success) return { error: "Give it a name and at least one day." };
  const m = await readOne(supabase, user.id, id);
  if (!m) return FAILED;
  const rhythm: Rhythm = p.data.days.length === 7 ? { type: "daily" } : { type: "weekdays", days: p.data.days };
  const end_date = m.target_date && m.target_date > start ? addDays(m.target_date, -1) : null;
  const activity = crypto.randomUUID();
  const { error } = await supabase.from("activities").insert({
    id: activity,
    user_id: user.id,
    mission_id: id,
    name: p.data.name,
    rhythm,
    start_date: start,
    end_date,
    scheduled_times: [],
    track_on_grid: true,
  });
  if (error) return FAILED;
  const rows = firstDays({ rhythm, start_date: start, end_date }, start).map((d) => ({ activity_id: activity, scheduled_for: d, status: "pending" as const, tags: [] }));
  if ((await supabase.from("activity_instances").insert(rows)).error) {
    await supabase.from("activities").delete().eq("id", activity);
    return FAILED;
  }
  refresh(user.id);
  return { ok: true };
}

/** Let a friend see what they do for it. One message says so, not one per activity. */
export async function shareMission(id: string, friendId: string): Promise<Result> {
  const { supabase, user } = await authed();
  const m = await readOne(supabase, user.id, id);
  if (!m) return FAILED;
  const { data } = await supabase
    .from("activities")
    .select("id, name")
    .eq("mission_id", id)
    .eq("user_id", user.id)
    .is("archived_at", null)
    .order("created_at")
    .order("id");
  const acts = (data ?? []) as Array<{ id: string; name: string }>;
  if (acts.length === 0) return { error: "Add something to do each week first." };
  const { data: had } = await supabase.from("activity_shares").select("activity_id").eq("owner_id", user.id).eq("shared_with_id", friendId);
  const already = new Set((had ?? []).map((s) => s.activity_id as string));
  const fresh = acts.filter((a) => !already.has(a.id));
  if (fresh.length === 0) return { ok: true };
  const { error } = await supabase
    .from("activity_shares")
    .insert(fresh.map((a) => ({ activity_id: a.id, owner_id: user.id, shared_with_id: friendId, share_progress: true })));
  if (error) return { error: "Couldn't share it. Are you still friends?" };
  const main = fresh.find((a) => a.id === m.plan?.longId) ?? fresh[0];
  await supabase.from("messages").insert({
    sender_id: user.id,
    recipient_id: friendId,
    body: "",
    quoted_activity_id: main.id,
    quoted_activity_name: fresh.length > 1 ? `${main.name} and ${fresh.length - 1} more, for ${m.name}`.slice(0, 200) : main.name,
    is_share_notification: true,
  });
  revalidatePath("/mission");
  revalidatePath("/friends");
  return { ok: true };
}
