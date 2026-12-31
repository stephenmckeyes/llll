// ---------------------------------------------------------------------------
// Server actions for activities (the unified producer).
// ---------------------------------------------------------------------------

"use server";

import { addDays } from "date-fns";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { dateField, readActivityForm, readRhythm } from "@/lib/domain/activity-form-data";
import { invalidateBackfillCache } from "@/lib/domain/backfill";
import { logCompletion, maybeAutoArchive } from "@/lib/domain/completions";
import { weekOf } from "@/lib/domain/week";
import { generateInstances } from "@/lib/domain/rhythms";
import { createClient } from "@/lib/supabase/server";
import type { Rhythm } from "@/lib/validators/rhythm";

export type ActivityFormState = { error: string } | null;

// How many days of instances to generate up front. Far enough that the
// today view rarely needs to backfill; small enough that recurrence edits
// don't strand many "stale" future instances.
const INSTANCE_HORIZON_DAYS = 30;

// ---------------------------------------------------------------------------
// createActivity — insert one activity + pre-generate its instances.
// ---------------------------------------------------------------------------

export async function createActivity(
  _prev: ActivityFormState,
  formData: FormData
): Promise<ActivityFormState> {
  const form = readActivityForm(formData);
  if ("error" in form) return form;
  const { columns } = form;
  const parsed = readRhythm(formData);
  if ("error" in parsed) return parsed;
  const { rhythm } = parsed;
  const rhythmType = String(formData.get("rhythmType") ?? "single");

  // ---- 3. Schedule range (start_date, end_date) ---------------------------
  // Selection submits MULTIPLE `startDate` form values — one per picked
  // date. For every other rhythm there's exactly one. We normalize into
  // a `startDates: string[]` list and fan out below.

  const todayStr = new Date().toISOString().slice(0, 10);
  const isSelection = rhythmType === "selection";
  const startDates = isSelection
    ? Array.from(
        new Set(
          formData
            .getAll("startDate")
            .map(dateField)
            .filter((v): v is string => v !== null)
        )
      ).sort()
    : [dateField(formData.get("startDate")) ?? todayStr];

  if (isSelection && startDates.length === 0) {
    return {
      error:
        "Selection needs at least one date — pick a start date or add one.",
    };
  }

  // For non-selection singles, end_date := start_date UNLESS the user set a
  // later end date, which makes it a MULTI-DAY EVENT spanning [start, end].
  // Selection fans out into one-day singles (end == start per iteration).
  // All other rhythms get the optional end_date from the form.
  let endDate: string | null;
  let multiDayEnd: string | null = null;
  if (rhythm.type === "single") {
    endDate = null; // per-activity end_date set in the loop below
    if (!isSelection) {
      const formEnd = dateField(formData.get("endDate"));
      if (formEnd && formEnd < startDates[0]) {
        return { error: "End date must be on or after the start date." };
      }
      multiDayEnd = formEnd && formEnd > startDates[0] ? formEnd : null;
    }
  } else {
    endDate = dateField(formData.get("endDate"));
    // Validate against the primary start date for non-selection cases;
    // selection always has end_date == that loop iteration's start_date.
    if (endDate && endDate < startDates[0]) {
      return { error: "End date must be on or after the start date." };
    }
  }

  // ---- 5+6. Insert + pre-generate instances ------------------------------
  // For non-selection: one iteration with the form's single start date.
  // For Unrhythmic Selection: one iteration per picked date — each
  // produces an independent `{type:"single"}` activity sharing every
  // other field. Once stored, the spawned activities are
  // indistinguishable from "Once" activities created individually.

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Adventures (migration 0096): "Add to my calendar" from an adventure
  // links the copy so completing it marks the adventure done. RLS only lets
  // us read adventures we can see, so a bogus id links nothing.
  let adventureLink: { adventure_id: string } | Record<string, never> = {};
  const adventureIdRaw = String(formData.get("adventureId") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(adventureIdRaw)) {
    const { data: adv } = await supabase
      .from("adventures")
      .select("id")
      .eq("id", adventureIdRaw)
      .maybeSingle();
    if (adv) adventureLink = { adventure_id: adventureIdRaw };
  }

  for (const startDate of startDates) {
    // Plain single: end == start (one day) unless multiDayEnd makes it a
    // span. Selection singles are always one day.
    const perActivityEndDate =
      rhythm.type === "single" ? multiDayEnd ?? startDate : endDate;

    const { data: activity, error: aerr } = await supabase
      .from("activities")
      .insert({
        user_id: user.id,
        ...columns,
        rhythm,
        start_date: startDate,
        end_date: perActivityEndDate,
        ...adventureLink,
      })
      .select("id")
      .single();

    if (aerr || !activity) {
      return { error: aerr?.message ?? "Could not save activity." };
    }

    const horizonStr = addDays(parseISODate(startDate), INSTANCE_HORIZON_DAYS)
      .toISOString()
      .slice(0, 10);
    const generationTo =
      perActivityEndDate !== null && perActivityEndDate < horizonStr
        ? perActivityEndDate
        : horizonStr;

    // A multi-day event materializes one occurrence per day across its span
    // (so it appears on every day + can render as a connected bar). Other
    // rhythms (incl. one-day singles) use their normal generation.
    const isSpan =
      rhythm.type === "single" &&
      perActivityEndDate !== null &&
      perActivityEndDate > startDate;
    const instances = isSpan
      ? generateInstances(
          { type: "daily" },
          { from: startDate, to: perActivityEndDate as string }
        )
      : generateInstances(rhythm, {
          from: startDate,
          to: generationTo,
        });

    if (instances.length > 0) {
      // Snapshot the activity's tags into each freshly-generated
      // instance. From here on, Edit Activity changes to
      // `default_skill_tags` will NOT affect this instance —
      // it owns its own tag copy.
      const rows = instances.map((i) => ({
        activity_id: activity.id,
        scheduled_for: i.scheduledFor,
        status: "pending" as const,
        tags: columns.default_skill_tags,
      }));
      const { error: ierr } = await supabase
        .from("activity_instances")
        .insert(rows);
      if (ierr) {
        return {
          error: `Activity saved, but generating its schedule failed: ${ierr.message}`,
        };
      }
    }
  }

  // The week's adventure (0129) isn't waiting for an answer any more.
  if (adventureLink.adventure_id) {
    await supabase
      .from("adventure_picks")
      .update({ answer: "added" })
      .eq("user_id", user.id)
      .eq("adventure_id", adventureLink.adventure_id);
  }

  // New activity = new generation work that backfill will need to do for any
  // far-future view. Reset the per-user throttle so it runs immediately.
  invalidateBackfillCache(user.id);

  redirect("/");
}

// ---------------------------------------------------------------------------
// createDraftActivity — "Save for later". Stashes an activity in the
// archive WITHOUT putting it on any calendar. Because it generates no
// instances, it can be saved with incomplete details: only a NAME is
// required. The rest is best-effort (an invalid rhythm falls back to
// "Once", malformed reminders are dropped). The user finishes + activates
// it later via Unarchive, which re-validates everything through the normal
// edit form before it goes live. No backfill impact (archived rows are
// never generated), so we don't touch the backfill cache.
// ---------------------------------------------------------------------------

export async function createDraftActivity(
  _prev: ActivityFormState,
  formData: FormData
): Promise<ActivityFormState> {
  const form = readActivityForm(formData, { draft: true });
  if ("error" in form) return form;
  // A draft doesn't need a finished schedule yet.
  const parsed = readRhythm(formData);
  const rhythm: Rhythm = "rhythm" in parsed ? parsed.rhythm : { type: "single" };

  // Dates are optional for a draft. Default start to today; pin a single's
  // end to its start so the row stays coherent if unarchived unchanged.
  const todayStr = new Date().toISOString().slice(0, 10);
  const startDate = dateField(formData.get("startDate")) ?? todayStr;
  const endDate =
    rhythm.type === "single"
      ? startDate
      : dateField(formData.get("endDate"));

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("activities").insert({
    user_id: user.id,
    ...form.columns,
    rhythm,
    start_date: startDate,
    end_date: endDate,
    // The whole point: parked in the archive, generating no instances.
    archived_at: new Date().toISOString(),
    keep_archived: true,
  });
  if (error) return { error: error.message };

  revalidatePath("/activities");
  redirect("/activities");
}

// ---------------------------------------------------------------------------
// createQuickSingle — used by the day calendar's inline "+ Add activity"
// field. Creates a one-off (rhythm: single) activity for the given date with
// safe defaults (no time, no tags, no reminders, priority medium, not on
// grid) so the user can capture a name in one keystroke and tap off / hit
// Enter. The "i" button on that row opens the full NewActivityModal instead.
// ---------------------------------------------------------------------------

export async function createQuickSingle(
  name: string,
  dateStr: string
): Promise<{ error: string } | { ok: true }> {
  const trimmed = name.trim();
  if (!trimmed) return { error: "Give the activity a name first." };
  if (trimmed.length > 120) return { error: "Name is too long (max 120)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { error: "Invalid date." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: act, error: aerr } = await supabase
    .from("activities")
    .insert({
      user_id: user.id,
      name: trimmed,
      notes: null,
      rhythm: { type: "single" },
      start_date: dateStr,
      end_date: dateStr,
      priority: 2,
      default_skill_tags: [],
      scheduled_times: [],
      reminders: [],
      track_on_grid: false,
    })
    .select("id")
    .single();
  if (aerr || !act) {
    return { error: aerr?.message ?? "Could not save activity." };
  }

  const { error: ierr } = await supabase.from("activity_instances").insert({
    activity_id: act.id,
    scheduled_for: dateStr,
    status: "pending" as const,
    tags: [],
  });
  if (ierr) {
    return {
      error: `Activity saved, but generating the day failed: ${ierr.message}`,
    };
  }

  invalidateBackfillCache(user.id);
  revalidatePath("/");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// completeInstance — wraps logCompletion() for the day-list tap on home.
// ---------------------------------------------------------------------------

/** Also returns how many times this repeating activity is done in that day's week. */
export async function completeInstance(instanceId: string): Promise<{ doneThisWeek: number } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await logCompletion(supabase, user.id, { instanceIds: [instanceId] });

  // Auto-archive on completion (migration 0026). For rhythm=single
  // activities flagged auto_archive=true, the parent activity is now
  // done and should move to Total View → Past so it stops cluttering
  // Active. We look up the activity via the instance we just
  // completed — one extra round-trip, only fires when the instance
  // belongs to a single with the flag set, no-op otherwise.
  await maybeAutoArchive(supabase, instanceId);

  // PERF: this action ONLY persists — it does NOT revalidatePath. The
  // day view hides the completed row optimistically (instant, no
  // main-thread-blocking re-render), and other surfaces (grid / week /
  // month) call router.refresh() from the modal after this resolves.
  // Forcing a full-page revalidation here was the "multiple seconds /
  // dropped taps / scroll glitch" cause on mobile: every tap re-ran
  // HomePage's queries + reconciled the 271-section day list. Dynamic
  // routes always re-fetch on navigation, so nothing goes stale beyond
  // the current render. (Also no invalidateBackfillCache — completing
  // doesn't change future instance generation.)

  const { data: inst } = await supabase
    .from("activity_instances")
    .select("activity_id, scheduled_for, activities!inner ( rhythm )")
    .eq("id", instanceId)
    .maybeSingle<{ activity_id: string; scheduled_for: string; activities: { rhythm: { type: string } } }>();
  if (!inst || inst.activities.rhythm.type === "single") return null;
  const [from, to] = weekOf(inst.scheduled_for);
  const { count } = await supabase
    .from("activity_instances")
    .select("id", { count: "exact", head: true })
    .eq("activity_id", inst.activity_id)
    .eq("status", "completed")
    .gte("scheduled_for", from)
    .lte("scheduled_for", to);
  return count ? { doneThisWeek: count } : null;
}


// ---------------------------------------------------------------------------
// setInstanceProgress — set the completion count for an instance to a
// specific number, then sync status. Used by the editable X/Y badge on
// frequency rows (for "I miss-clicked +1" undo, or "I did 3 of them at
// once, mark them all done" mass-fill).
//
// Implementation:
//   - delta > 0 → add new completions through logCompletion (so XP/streaks
//     hooks still run when we add them).
//   - delta < 0 → delete the most recent N completions linked to this
//     instance. completion_instances rows cascade. History for OTHER
//     instances is unaffected.
// ---------------------------------------------------------------------------

export async function setInstanceProgress(
  instanceId: string,
  targetCount: number
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const safeTarget = Math.max(0, Math.floor(targetCount));

  // Existing links, most-recent-first (we'll trim from the top if removing).
  const { data: links } = await supabase
    .from("completion_instances")
    .select("completion_id, created_at")
    .eq("instance_id", instanceId)
    .order("created_at", { ascending: false });

  const current = links?.length ?? 0;
  const delta = safeTarget - current;

  if (delta > 0) {
    for (let i = 0; i < delta; i++) {
      await logCompletion(supabase, user.id, { instanceIds: [instanceId] });
    }
  } else if (delta < 0) {
    const toDelete = (links ?? [])
      .slice(0, -delta)
      .map((l) => l.completion_id as string);
    if (toDelete.length > 0) {
      // Delete the completions themselves; the link rows cascade.
      await supabase.from("completions").delete().in("id", toDelete);
    }
  }

  // Sync the instance status against the activity's target.
  // Target matches logCompletion's logic: frequency → rhythm.count;
  // any rhythm with > 1 scheduled times → scheduled_times.length;
  // otherwise → 1. Keeps multi-time daily/weekdays/etc. consistent
  // with the per-row +1 UX.
  const { data: inst } = await supabase
    .from("activity_instances")
    .select("activities ( rhythm, scheduled_times )")
    .eq("id", instanceId)
    .single();
  const activity = (
    inst as {
      activities?: {
        rhythm?: { type?: string; count?: number };
        scheduled_times?: string[] | null;
      };
    } | null
  )?.activities;
  const rhythm = activity?.rhythm;
  const scheduledTimes = activity?.scheduled_times ?? [];
  const target =
    rhythm?.type === "frequency"
      ? rhythm.count ?? 1
      : scheduledTimes.length > 1
        ? scheduledTimes.length
        : 1;
  const newStatus = safeTarget >= target ? "completed" : "pending";

  await supabase
    .from("activity_instances")
    .update({ status: newStatus })
    .eq("id", instanceId);

  // PERF: no backfill invalidation — changing an instance's completion
  // count / status doesn't affect future instance generation. (Same
  // reasoning as completeInstance.)
  revalidatePath("/");
}

// ---------------------------------------------------------------------------
// archiveActivity — soft-delete. The row stays for history; today/week
// queries filter on archived_at IS NULL so it disappears from active
// surfaces. RLS already scopes to the owning user.
//
// `keep` (migration 0094): true = "save it to Archive" (you mean to come back
// to it); false (default) = it goes to Past with everything else finished.
// ---------------------------------------------------------------------------

export async function archiveActivity(
  activityId: string,
  opts: { keep?: boolean } = {}
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await supabase
    .from("activities")
    .update({ archived_at: new Date().toISOString(), keep_archived: opts.keep === true })
    .eq("id", activityId);

  // Drop the future pending occurrences (today onward). Without this they'd
  // linger and turn "overdue/unlabeled" during the archived gap, which would
  // BREAK the streak — but dropping should PAUSE it. computeStreak walks the
  // actual instance rows, so removing the gap rows lets the streak resume
  // seamlessly when the activity is unarchived (the pre-archive completions
  // connect straight to the post-unarchive ones). Past occurrences (already
  // missed before the drop) stay — those correctly count against the streak.
  const todayStr = new Date().toISOString().slice(0, 10);
  await supabase
    .from("activity_instances")
    .delete()
    .eq("activity_id", activityId)
    .eq("status", "pending")
    .gte("scheduled_for", todayStr);

  // Archived activities are excluded from backfill — drop the cache so the
  // next page-load doesn't keep extending an activity the user just hid.
  invalidateBackfillCache(user.id);
  revalidatePath("/");
  revalidatePath("/activities");
}

// ---------------------------------------------------------------------------
// setKeepArchived (migration 0094) — move an activity between Total View's
// Past and Archived buckets. Keeping it (→ Archived) also takes it off the
// calendar if it was still live; un-keeping (→ Past) leaves it archived.
// ---------------------------------------------------------------------------

export async function setKeepArchived(activityId: string, keep: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("activities")
    .select("archived_at")
    .eq("id", activityId)
    .maybeSingle();
  if (!data) return;
  if (keep && !(data as { archived_at: string | null }).archived_at) {
    // Same as Drop → Archive (also clears its future pending occurrences).
    await archiveActivity(activityId, { keep: true });
    return;
  }
  await supabase.from("activities").update({ keep_archived: keep }).eq("id", activityId);
  revalidatePath("/activities");
}

// ---------------------------------------------------------------------------
// setTrackOnGrid — toggle whether an activity shows in the Grid view
// (migration 0016). Doesn't touch tracking itself, just grid display.
// ---------------------------------------------------------------------------

export async function setTrackOnGrid(activityId: string, value: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await supabase
    .from("activities")
    .update({ track_on_grid: value })
    .eq("id", activityId)
    .eq("user_id", user.id);

  revalidatePath("/");
  revalidatePath("/activities");
}

export async function unarchiveActivity(activityId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await supabase
    .from("activities")
    .update({ archived_at: null, keep_archived: false })
    .eq("id", activityId);

  // Re-included in the active set ⇒ backfill needs to re-extend it.
  invalidateBackfillCache(user.id);
  revalidatePath("/");
  revalidatePath("/activities");
}

// ---------------------------------------------------------------------------
// updateInstanceComment — a per-occurrence reflection ("5km, felt great",
// "skipped, kid sick"). Distinct from per-occurrence override notes and
// from the activity's default notes. Empty / whitespace-only clears the
// comment (NULL in the DB). Shared with any friend who has share_progress
// on the parent activity.
// ---------------------------------------------------------------------------

const COMMENT_MAX_LEN = 2000;

export async function updateInstanceComment(
  instanceId: string,
  comment: string | null
): Promise<{ error: string } | { ok: true }> {
  const trimmed = (comment ?? "").trim();
  if (trimmed.length > COMMENT_MAX_LEN) {
    return { error: `Comment too long (max ${COMMENT_MAX_LEN}).` };
  }
  const value = trimmed.length === 0 ? null : trimmed;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("activity_instances")
    .update({ comment: value })
    .eq("id", instanceId);
  if (error) return { error: error.message };

  revalidatePath("/");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// missInstance — for one-off tasks (rhythm === 'single'), RESCHEDULE the
// task to max(today, scheduled_for + 1) instead of finalising it as missed:
// past-dated tasks jump to today, today's task rolls to tomorrow. This
// matches the "a task that got missed still needs doing" mental model —
// the user shouldn't have to keep re-adding the same errand.
//
// For rhythmic activities (daily / weekdays / interval / frequency) we keep
// the legacy behavior: status flips to 'missed', no reschedule. The next
// scheduled occurrence is already on the calendar for those.
//
// Like completeInstance, this action ONLY persists — no revalidatePath. A
// revalidation from a server action re-renders the calling page at once,
// which reset the Day list's mark-in-place state and yanked the "✗ Missed"
// row away before the user could Unlabel it (or tap the next row). Callers
// that need fresh data (the activity modal) router.refresh() themselves;
// the Day list picks up the reschedule on the next navigation.
//
// The return shape says what the miss rolled forward so an in-place Unlabel
// can undo it (see unlabelInstance's `undo`).
// ---------------------------------------------------------------------------

export type MissInstanceResult =
  | { rescheduled: false; makeupInstanceId?: string }
  | { rescheduled: true; newDate: string; fromDate: string };

function ymdInUserTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function ymdPlusDays(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export async function missInstance(
  instanceId: string
): Promise<MissInstanceResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Pull the instance + parent activity's rhythm + rollover toggles in
  // one round-trip. The rhythm and toggles together decide whether we
  // reschedule (single), shift the rhythm, insert a make-up, or just
  // record the miss.
  const { data: instRow } = await supabase
    .from("activity_instances")
    .select(
      "id, scheduled_for, activities ( id, rhythm, start_date, end_date, rollover_missed_days, rollover_change_rhythm, auto_archive )"
    )
    .eq("id", instanceId)
    .maybeSingle();

  type ActivityMeta = {
    id: string;
    rhythm: Rhythm;
    start_date: string;
    end_date: string | null;
    rollover_missed_days: boolean;
    rollover_change_rhythm: boolean;
    auto_archive: boolean;
  };
  type Row = {
    id: string;
    scheduled_for: string;
    activities: ActivityMeta | null;
  };
  const inst = instRow as Row | null;

  if (!inst || !inst.activities) {
    // Missing/malformed — legacy fallback so the tap isn't a no-op.
    await supabase
      .from("activity_instances")
      .update({ status: "missed" })
      .eq("id", instanceId);
    return { rescheduled: false };
  }

  const activity = inst.activities;
  const rhythm = activity.rhythm;

  // ---------- Single: reschedule instead of finalising missed ----------
  // The reschedule is now opt-in via activity.rollover_missed_days
  // (default TRUE per migration 0022, exposed as a checkbox on the
  // Once form). Users who want the classic "hard-missed" verdict for a
  // one-off task uncheck it.
  if (rhythm.type === "single") {
    if (!activity.rollover_missed_days) {
      await supabase
        .from("activity_instances")
        .update({ status: "missed" })
        .eq("id", instanceId);
      // Finalising a single as missed counts as "done" for auto-archive
      // (once nothing of it is left — a multi-day event waits for its last day).
      await maybeAutoArchive(supabase, instanceId);
      return { rescheduled: false };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("timezone")
      .eq("id", user.id)
      .maybeSingle();
    const tz = ((profile as { timezone?: string | null } | null)?.timezone) ?? "UTC";
    const today = ymdInUserTz(tz);
    const nextDay = ymdPlusDays(inst.scheduled_for, 1);
    const newDate = today > nextDay ? today : nextDay;

    if (newDate === inst.scheduled_for) {
      await supabase
        .from("activity_instances")
        .update({ status: "missed" })
        .eq("id", instanceId);
      await maybeAutoArchive(supabase, instanceId);
      return { rescheduled: false };
    }

    await Promise.all([
      supabase
        .from("activity_instances")
        .update({ scheduled_for: newDate })
        .eq("id", instanceId),
      supabase
        .from("activities")
        .update({ start_date: newDate, end_date: newDate })
        .eq("id", activity.id),
    ]);
    invalidateBackfillCache(user.id);
    return { rescheduled: true, newDate, fromDate: inst.scheduled_for };
  }

  // ---------- Recurring: mark missed, then apply rollover toggles ------
  await supabase
    .from("activity_instances")
    .update({ status: "missed" })
    .eq("id", instanceId);

  const nextDay = ymdPlusDays(inst.scheduled_for, 1);
  let anySchemaChange = false;
  let makeupInstanceId: string | undefined;

  // "Rollover and change rhythm" runs FIRST so the schedule-shift's
  // regen defines a clean canvas; "Rollover missed days" then either
  // inserts a make-up on next-day (or hits the unique index harmlessly
  // if the shifted schedule already put an occurrence there).
  if (activity.rollover_change_rhythm) {
    const changed = await shiftRhythmForward({
      supabase,
      activityId: activity.id,
      rhythm,
      currentStartDate: activity.start_date,
      currentEndDate: activity.end_date,
      missedDate: inst.scheduled_for,
      newAnchor: nextDay,
    });
    if (changed) anySchemaChange = true;
  }

  if (activity.rollover_missed_days) {
    // Idempotent via the (activity_id, scheduled_for) unique index —
    // any collision (e.g. daily activity where tomorrow already exists)
    // is silently ignored. The returned row (only present when one was
    // actually inserted) is the make-up an Unlabel should remove.
    const { data: inserted } = await supabase
      .from("activity_instances")
      .upsert(
        {
          activity_id: activity.id,
          scheduled_for: nextDay,
          status: "pending",
          tags: [],
        },
        { onConflict: "activity_id,scheduled_for", ignoreDuplicates: true }
      )
      .select("id");
    makeupInstanceId = (inserted as Array<{ id: string }> | null)?.[0]?.id;
    anySchemaChange = true;
  }

  if (anySchemaChange) invalidateBackfillCache(user.id);
  return { rescheduled: false, makeupInstanceId };
}

// ---------------------------------------------------------------------------
// shiftRhythmForward — implements the "Rollover and change rhythm" toggle.
//
// Different rhythm types shift differently:
//   - interval:  bump start_date to newAnchor (missed_date + 1). The
//                anchor becomes the new phase.
//   - weekdays:  rotate the selected days by +1 (mon → tue, etc.). A day
//                that was "sun" wraps to "mon".
//   - frequency: bump start_date so the period anchor moves forward by 1
//                day. Progress on the current-period instance stays put.
//   - daily:     no-op (every day is already scheduled).
//   - single:    unreachable — handled by the caller before we get here.
//
// After mutating the activity row, DELETE all pending future instances
// from missed_date+1 onward and regenerate from the new anchor. Past
// instances (completed, missed, or pending-before-the-miss) stay put —
// they're history.
//
// Returns true when it changed something the caller should revalidate.
// ---------------------------------------------------------------------------

async function shiftRhythmForward({
  supabase,
  activityId,
  rhythm,
  currentStartDate,
  currentEndDate,
  missedDate,
  newAnchor,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  activityId: string;
  rhythm: Rhythm;
  currentStartDate: string;
  currentEndDate: string | null;
  missedDate: string;
  newAnchor: string;
}): Promise<boolean> {
  let updatedRhythm: Rhythm = rhythm;
  let updatedStartDate: string = currentStartDate;

  switch (rhythm.type) {
    case "daily":
      // Every day is already scheduled — nothing to shift.
      return false;
    case "interval":
    case "frequency":
      // Both anchor to start_date. Moving the anchor forward by 1 day
      // shifts every future occurrence by 1 day.
      updatedStartDate = newAnchor;
      break;
    case "weekdays": {
      const nextByName: Record<string, "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"> = {
        sun: "mon",
        mon: "tue",
        tue: "wed",
        wed: "thu",
        thu: "fri",
        fri: "sat",
        sat: "sun",
      };
      updatedRhythm = {
        type: "weekdays",
        days: rhythm.days.map((d) => nextByName[d] ?? d),
      };
      break;
    }
    case "single":
      return false;
  }

  await supabase
    .from("activities")
    .update({
      rhythm: updatedRhythm,
      start_date: updatedStartDate,
    })
    .eq("id", activityId);

  // Wipe every pending instance from the day AFTER the miss onward, so
  // regen can lay the shifted schedule down cleanly. missedDate itself
  // already has status=missed (set by the caller); we don't touch it.
  await supabase
    .from("activity_instances")
    .delete()
    .eq("activity_id", activityId)
    .eq("status", "pending")
    .gt("scheduled_for", missedDate);

  // Regenerate from the new anchor out to a comfortable horizon. The
  // ensureInstancesBackfilled pass on the next page render will extend
  // further if needed; here we just make sure the near-term calendar
  // stays populated.
  const horizonYmd = ymdPlusDays(newAnchor, INSTANCE_HORIZON_DAYS);
  const rangeTo =
    currentEndDate !== null && currentEndDate < horizonYmd
      ? currentEndDate
      : horizonYmd;

  if (rangeTo >= newAnchor) {
    const fresh = generateInstances(updatedRhythm, {
      from: newAnchor,
      to: rangeTo,
    });
    if (fresh.length > 0) {
      const rows = fresh.map((i) => ({
        activity_id: activityId,
        scheduled_for: i.scheduledFor,
        status: "pending" as const,
        tags: [],
      }));
      await supabase
        .from("activity_instances")
        .upsert(rows, {
          onConflict: "activity_id,scheduled_for",
          ignoreDuplicates: true,
        });
    }
  }
  return true;
}


// ---------------------------------------------------------------------------
// unlabelInstance — revert a completed/missed occurrence back to pending.
// For accidental taps: from the Completed/Missed dropdown the modal offers
// "Unlabel" in place of the verdict the row already carries.
//
// If it was completed, we also remove the linked completion(s) so the
// occurrence truly resets (X/Y count back to 0). Missed rows have no
// completions to clean up.
// ---------------------------------------------------------------------------

/** What an in-place Unlabel should undo from the miss it reverts (the
 *  MissInstanceResult the row got back): move a rescheduled one-off back to
 *  its original day, and/or drop the make-up occurrence the miss inserted.
 *  A "rollover and change rhythm" shift is NOT undone. */
export type UnlabelUndo = { restoreDate?: string; makeupInstanceId?: string };

export async function unlabelInstance(instanceId: string, undo?: UnlabelUndo) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: links } = await supabase
    .from("completion_instances")
    .select("completion_id")
    .eq("instance_id", instanceId);
  const completionIds = Array.from(
    new Set(((links ?? []) as Array<{ completion_id: string }>).map(
      (l) => l.completion_id
    ))
  );
  if (completionIds.length > 0) {
    // Deleting the completion cascades to its completion_instances rows.
    await supabase.from("completions").delete().in("id", completionIds);
  }

  await supabase
    .from("activity_instances")
    .update({ status: "pending" })
    .eq("id", instanceId);

  // Undo an auto-archive (a one-off that archived itself when completed /
  // missed): it's back on the calendar. Never touches one you archived by
  // hand to keep (keep_archived).
  {
    const { data: row } = await supabase
      .from("activity_instances")
      .select("activities ( id, auto_archive, archived_at, keep_archived )")
      .eq("id", instanceId)
      .maybeSingle();
    const act = (row as {
      activities: { id: string; auto_archive: boolean; archived_at: string | null; keep_archived: boolean } | null;
    } | null)?.activities;
    if (act?.archived_at && act.auto_archive && !act.keep_archived) {
      await supabase.from("activities").update({ archived_at: null }).eq("id", act.id);
      invalidateBackfillCache(user.id);
    }
  }

  if (undo?.makeupInstanceId) {
    // Only an untouched make-up (still pending) is removed.
    await supabase
      .from("activity_instances")
      .delete()
      .eq("id", undo.makeupInstanceId)
      .eq("status", "pending");
    invalidateBackfillCache(user.id);
  }

  if (undo?.restoreDate && /^\d{4}-\d{2}-\d{2}$/.test(undo.restoreDate)) {
    // Undo a one-off's miss-reschedule: back to its original day. Only
    // singles are ever rescheduled, so guard on the rhythm.
    const { data: row } = await supabase
      .from("activity_instances")
      .select("activity_id, activities ( rhythm )")
      .eq("id", instanceId)
      .maybeSingle();
    const r = row as { activity_id: string; activities: { rhythm: Rhythm } | null } | null;
    if (r && r.activities?.rhythm.type === "single") {
      await Promise.all([
        supabase
          .from("activity_instances")
          .update({ scheduled_for: undo.restoreDate })
          .eq("id", instanceId),
        supabase
          .from("activities")
          .update({ start_date: undo.restoreDate, end_date: undo.restoreDate })
          .eq("id", r.activity_id),
      ]);
      invalidateBackfillCache(user.id);
    }
  }

  // Per-occurrence change, no future-generation impact → no backfill
  // invalidation. The modal calls router.refresh() so the day view moves
  // the row from the Completed/Missed dropdown back to the active list.
}

// ---------------------------------------------------------------------------
// deleteActivity — PERMANENT hard delete. Cascading FKs wipe instances and
// linked completions. Only allowed for already-archived rows; the UI in
// /activities exposes this only in the Archived section, by design.
// ---------------------------------------------------------------------------

export async function deleteActivity(activityId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Belt-and-suspenders: verify the row is already archived before deleting.
  const { data: a } = await supabase
    .from("activities")
    .select("archived_at")
    .eq("id", activityId)
    .single();
  if (!a || !a.archived_at) {
    // Refuse to delete a non-archived activity. UI should never trigger
    // this path, but if it does, fail silently rather than vaporize data.
    return;
  }

  await supabase.from("activities").delete().eq("id", activityId);

  invalidateBackfillCache(user.id);
  revalidatePath("/activities");
  revalidatePath("/");
}

// ---------------------------------------------------------------------------

function parseISODate(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
