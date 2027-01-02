// ---------------------------------------------------------------------------
// ensureInstancesBackfilled — call this when serving any view that depends
// on activity_instances being populated up to some future date.
//
// At activity-creation time we only generate FILLED_AHEAD days of
// instances. For indefinite rhythms (no end_date), the calendar would
// silently "run out" once the user looks past that horizon. This helper
// extends every active activity's instance set up to `throughDateStr`,
// idempotently — already-present instances are skipped via the
// (activity_id, scheduled_for) unique index + ignoreDuplicates on upsert.
//
// Performance:
//   - In-memory throttle: re-runs at most once per hour per user. The
//     cache resets on server restart (in dev). For production
//     deployments, we'll migrate this to a profiles.last_backfilled_at
//     column.
//   - Only fetches FUTURE instances when checking "what's the latest
//     scheduled date per activity" — past instances aren't relevant for
//     extending forward, so they don't need to come back across the wire.
//   - Edits that affect generation (rhythm changes, date changes,
//     archive/unarchive) call invalidateBackfillCache(userId) so the
//     next page load runs backfill immediately, not an hour from now.
// ---------------------------------------------------------------------------

import type { SupabaseClient } from "@supabase/supabase-js";

import { allRows } from "@/lib/supabase/all-rows";

import { FILLED_AHEAD } from "@/lib/domain/day-window";
import { generateInstances } from "@/lib/domain/rhythms";
import { parseWorkoutPlan, planOn } from "@/lib/domain/workout-plan";
import type { Rhythm } from "@/lib/validators/rhythm";

const THROTTLE_MS = 60 * 60 * 1000; // 1 hour
const lastBackfillByUser = new Map<string, number>();

export function invalidateBackfillCache(userId: string): void {
  lastBackfillByUser.delete(userId);
}

/** The dates to write down for a new activity: its first month, and from today through
 *  FILLED_AHEAD, so the calendar is right the first time it's opened. */
export function firstDays(
  activity: { rhythm: Rhythm; start_date: string; end_date: string | null },
  todayStr: string,
  /** Farther ahead, for one that builds toward a day. */
  through = ""
): string[] {
  const { rhythm, start_date: start, end_date: end } = activity;
  const filled = plusDays(start > todayStr ? start : todayStr, FILLED_AHEAD);
  const ahead = through > filled ? through : filled;
  const firstMonth = plusDays(start, 30);
  return generateInstances(rhythm, { from: start, to: end && end < ahead ? end : ahead })
    .map((i) => i.scheduledFor)
    .filter((d) => d <= firstMonth || d >= todayStr);
}

/** The dates an activity is missing between its last one ahead and `through`. */
export function datesToAdd(
  activity: { rhythm: Rhythm; start_date: string; end_date: string | null },
  latestFuture: string | null,
  todayStr: string,
  through: string
): string[] {
  const to = activity.end_date && activity.end_date < through ? activity.end_date : through;
  if (latestFuture && latestFuture >= to) return []; // covered
  // With nothing ahead, start at today (past days stay as they are) or at the
  // start date if that's still to come.
  const from = latestFuture
    ? plusDays(latestFuture, 1)
    : activity.start_date > todayStr
      ? activity.start_date
      : todayStr;
  if (from > to) return [];
  return generateInstances(
    activity.rhythm,
    { from, to },
    // Keep the beat: the day after the last one isn't a new start.
    { anchor: activity.rhythm.type === "cycle" ? activity.start_date : (latestFuture ?? activity.start_date) }
  ).map((i) => i.scheduledFor);
}

export async function ensureInstancesBackfilled(
  supabase: SupabaseClient,
  userId: string,
  throughDateStr: string
): Promise<void> {
  const last = lastBackfillByUser.get(userId);
  if (last && Date.now() - last < THROTTLE_MS) return;
  // Said up front: it runs behind the page, and two pages opened together
  // shouldn't both do it.
  lastBackfillByUser.set(userId, Date.now());

  const todayStr = new Date().toISOString().slice(0, 10);

  const { data: activities } = await supabase
    .from("activities")
    .select("id, rhythm, start_date, end_date, default_skill_tags")
    .eq("user_id", userId)
    .is("archived_at", null);

  if (!activities || activities.length === 0) return;

  const activityIds = activities.map((a) => a.id);

  // Only fetch FUTURE instances — past ones don't affect "where do we
  // need to extend to". Massively cuts the result size for users with
  // years of history.
  const { data: futureInstances } = await allRows((a, z) =>
    supabase
      .from("activity_instances")
      .select("activity_id, scheduled_for")
      .in("activity_id", activityIds)
      .gte("scheduled_for", todayStr)
      .order("scheduled_for", { ascending: false })
      .order("id")
      .range(a, z)
  );

  const latestFutureByActivity = new Map<string, string>();
  for (const inst of futureInstances ?? []) {
    if (!latestFutureByActivity.has(inst.activity_id)) {
      latestFutureByActivity.set(inst.activity_id, inst.scheduled_for);
    }
  }

  const rows: Array<{ activity_id: string; scheduled_for: string; status: "pending"; tags: string[] }> = [];
  for (const activity of activities as Array<{
    id: string;
    rhythm: Rhythm;
    start_date: string;
    end_date: string | null;
    default_skill_tags: string[] | null;
  }>) {
    let toGenerate: string[] = [];
    try {
      toGenerate = datesToAdd(
        activity,
        latestFutureByActivity.get(activity.id) ?? null,
        todayStr,
        throughDateStr
      );
    } catch {
      continue;
    }

    // Snapshot the activity's CURRENT tags into each generated
    // instance. Background backfill is one of the paths that creates
    // new instances; without this, those instances would land with
    // empty tags. From here on Edit Activity changes don't propagate
    // backward through these rows.
    const tagsSnapshot = activity.default_skill_tags ?? [];
    for (const date of toGenerate) {
      rows.push({ activity_id: activity.id, scheduled_for: date, status: "pending", tags: tagsSnapshot });
    }
  }

  // The workout plan's days each say what that day is (0133).
  if (rows.length > 0) {
    const { data } = await supabase
      .from("workout_plans")
      .select("plan, activity_id")
      .eq("user_id", userId)
      .not("activity_id", "is", null)
      .maybeSingle();
    const plan = parseWorkoutPlan((data as { plan: unknown } | null)?.plan);
    if (plan)
      for (const r of rows.filter((x) => x.activity_id === data!.activity_id)) {
        const day = planOn(plan, r.scheduled_for);
        if (day) Object.assign(r, day);
        else rows.splice(rows.indexOf(r), 1);
      }
  }

  // Everything together, not one trip per activity.
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from("activity_instances").upsert(rows.slice(i, i + 500), {
      onConflict: "activity_id,scheduled_for",
      ignoreDuplicates: true,
    });
    // Left for the next page to try again.
    if (error) return invalidateBackfillCache(userId);
  }
}

function plusDays(yyyyMmDd: string, n: number): string {
  return new Date(Date.parse(`${yyyyMmDd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
