"use server";

// Saving the edit page (/activities/[id]/edit) and Unarchive: a whole activity,
// or one day of a repeating one.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { dateField, readActivityForm, readRhythm, sameValue } from "@/lib/domain/activity-form-data";
import { datesToAdd, invalidateBackfillCache } from "@/lib/domain/backfill";
import { canSplitDay, oneDayChange, sameBeat, type DayRow, type Series } from "@/lib/domain/edit-one-day";
import { addDaysTo } from "@/lib/domain/health";
import { savePriority } from "@/lib/domain/priority";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { createClient } from "@/lib/supabase/server";
import type { Rhythm } from "@/lib/validators/rhythm";

export type SaveState = { error: string } | { ok: true } | null;

/** How far ahead days are made on saving. Looking further ahead makes more. */
const DAYS_AHEAD = 30;

async function me() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  return { supabase, user, todayStr: todayInTimeZone(profile?.timezone) };
}

/** Save a whole activity. Days already done or missed never change. */
export async function saveActivity(activityId: string, _prev: SaveState, fd: FormData): Promise<SaveState> {
  return save(activityId, fd, false);
}

/** The same, and put it back on the calendar. */
export async function unarchiveActivityWithEdit(
  activityId: string,
  _prev: SaveState,
  fd: FormData
): Promise<SaveState> {
  return save(activityId, fd, true);
}

async function save(activityId: string, fd: FormData, unarchive: boolean): Promise<SaveState> {
  const form = readActivityForm(fd);
  if ("error" in form) return form;
  const parsed = readRhythm(fd);
  if ("error" in parsed) return parsed;
  const { rhythm } = parsed;
  const { supabase, user, todayStr } = await me();

  const { data: old } = await supabase
    .from("activities")
    .select("rhythm, start_date, end_date, archived_at, default_skill_tags")
    .eq("id", activityId)
    .eq("user_id", user.id)
    .maybeSingle<{
      rhythm: Rhythm;
      start_date: string;
      end_date: string | null;
      archived_at: string | null;
      default_skill_tags: string[] | null;
    }>();
  if (!old) return { error: "That activity isn't there anymore." };

  const start = dateField(fd.get("startDate")) ?? todayStr;
  let end = dateField(fd.get("endDate"));
  if (end && end < start) return { error: "End date must be on or after the start date." };
  // A "Once" with a later end date is an event over several days.
  if (rhythm.type === "single") end ??= start;
  const isOneDay = rhythm.type === "single" && end === start;
  const oldEnd = old.rhythm.type === "single" ? (old.end_date ?? old.start_date) : old.end_date;
  const wasOneDay = old.rhythm.type === "single" && oldEnd === old.start_date;

  const { error } = await supabase
    .from("activities")
    .update({
      ...form.columns,
      rhythm,
      start_date: start,
      end_date: end,
      ...(unarchive ? { archived_at: null, keep_archived: false } : {}),
    })
    .eq("id", activityId);
  if (error) return { error: error.message };
  await savePriority(supabase, user.id, activityId, fd);

  if (isOneDay) {
    // Its one day has nothing of its own to say anymore: the form showed those values and saved them above.
    await supabase
      .from("activity_instances")
      .update({
        name: null,
        notes: null,
        priority: null,
        place: null,
        planned_on: null,
        planned_time: null,
        planned_end_time: null,
      })
      .eq("activity_id", activityId);
  }

  // Off the calendar: it gets its days when it's brought back.
  if (old.archived_at && !unarchive) {
    revalidatePath("/activities");
    return { ok: true };
  }
  const sameDays = !unarchive && sameBeat(rhythm, old.rhythm) && start === old.start_date && end === oldEnd;
  if (sameDays) {
    // The days stay as they are, along with anything set on just one of them.
    if (!sameValue(form.columns.default_skill_tags, old.default_skill_tags ?? [])) {
      await supabase
        .from("activity_instances")
        .update({ tags: form.columns.default_skill_tags })
        .eq("activity_id", activityId)
        .eq("status", "pending")
        .gte("scheduled_for", todayStr);
    }
  } else if (!(!unarchive && wasOneDay && isOneDay && (await moveOnlyDay(activityId, start)))) {
    const failed = await remakeDays(activityId, { rhythm, start, end, tags: form.columns.default_skill_tags }, todayStr);
    if (failed) return { error: failed };
  }

  invalidateBackfillCache(user.id);
  revalidatePath("/");
  revalidatePath("/activities");
  return { ok: true };
}

/** A one-time activity keeps its row, so its comment and mark move with it. */
async function moveOnlyDay(activityId: string, to: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("activity_instances").select("id").eq("activity_id", activityId).limit(2);
  if (data?.length !== 1) return false;
  const { error } = await supabase.from("activity_instances").update({ scheduled_for: to }).eq("id", data[0].id);
  return !error;
}

/** Replace the days still to come with the new rhythm's, counted from its start date. */
async function remakeDays(
  activityId: string,
  a: { rhythm: Rhythm; start: string; end: string | null; tags: string[] },
  todayStr: string
): Promise<string | null> {
  const supabase = await createClient();
  const { error: cleared } = await supabase
    .from("activity_instances")
    .delete()
    .eq("activity_id", activityId)
    .eq("status", "pending")
    .gte("scheduled_for", todayStr);
  if (cleared) return cleared.message;

  const overDays = a.rhythm.type === "single" && a.end !== null && a.end > a.start;
  const from = a.start > todayStr ? a.start : todayStr;
  const days = datesToAdd(
    { rhythm: overDays ? { type: "daily" } : a.rhythm, start_date: a.start, end_date: a.end },
    null,
    todayStr,
    overDays ? (a.end as string) : addDaysTo(from, DAYS_AHEAD)
  );
  if (days.length === 0) return null;
  // Today may already be marked: that row stays, and the rest go in around it.
  const { error } = await supabase.from("activity_instances").upsert(
    days.map((d) => ({ activity_id: activityId, scheduled_for: d, status: "pending" as const, tags: a.tags })),
    { onConflict: "activity_id,scheduled_for", ignoreDuplicates: true }
  );
  return error?.message ?? null;
}

/** Save changes to one day of a repeating activity. The other days don't change. */
export async function saveOneDay(instanceId: string, _prev: SaveState, fd: FormData): Promise<SaveState> {
  const form = readActivityForm(fd);
  if ("error" in form) return form;
  const { supabase, user } = await me();

  const { data: day } = await supabase
    .from("activity_instances")
    .select(
      `scheduled_for, status, name, notes, place, planned_on, planned_time, planned_end_time,
       activities!inner ( id, name, notes, place, rhythm, end_date, scheduled_times, scheduled_end_times, reminders,
         rollover_missed_days, completion_mode, entry_kind, entry_schema, adventure_id, linked_community_activity_id )`
    )
    .eq("id", instanceId)
    .eq("activities.user_id", user.id)
    .maybeSingle<
      DayRow & {
        status: string;
        activities: Series & {
          id: string;
          rhythm: Rhythm;
          end_date: string | null;
          adventure_id: string | null;
          linked_community_activity_id: string | null;
        };
      }
    >();
  if (!day) return { error: "That day isn't there anymore." };
  const series = day.activities;
  const date = dateField(fd.get("startDate")) ?? day.scheduled_for;

  if (date !== day.scheduled_for) {
    const { count } = await supabase
      .from("activity_instances")
      .select("id", { count: "exact", head: true })
      .eq("activity_id", series.id)
      .eq("scheduled_for", date);
    if (count) return { error: "It's already on that day. Pick another." };
  }

  const change = oneDayChange(series, day, form.columns, date);
  if (change !== "own") {
    const { error } = await supabase
      .from("activity_instances")
      .update({ ...change, scheduled_for: date })
      .eq("id", instanceId);
    if (error) return { error: error.message };
  } else {
    if (!canSplitDay(series)) return { error: "For one day of this, only one time can be set." };
    const done = day.status !== "pending";
    const { data: own, error } = await supabase
      .from("activities")
      .insert({
        user_id: user.id,
        ...form.columns,
        rhythm: { type: "single" },
        start_date: date,
        end_date: date,
        // These belong to the whole activity, so the one day doesn't repeat them.
        track_on_grid: false,
        pinned: false,
        auto_archive: true,
        archived_at: done ? new Date().toISOString() : null,
        adventure_id: series.adventure_id,
      })
      .select("id")
      .single();
    if (error || !own) return { error: error?.message ?? "Couldn't save that." };
    const { error: moved } = await supabase
      .from("activity_instances")
      .update({
        activity_id: own.id,
        scheduled_for: date,
        name: null,
        notes: null,
        priority: null,
        place: null,
        planned_on: null,
        planned_time: null,
        planned_end_time: null,
      })
      .eq("id", instanceId);
    if (moved) {
      await supabase.from("activities").delete().eq("id", own.id);
      return { error: moved.message };
    }
    // If that was the last day before the end date, end it sooner, or topping up would add the day back.
    if (series.end_date) {
      const { count } = await supabase
        .from("activity_instances")
        .select("id", { count: "exact", head: true })
        .eq("activity_id", series.id)
        .gt("scheduled_for", day.scheduled_for);
      if (count === 0) {
        await supabase.from("activities").update({ end_date: addDaysTo(day.scheduled_for, -1) }).eq("id", series.id);
      }
    }
  }

  invalidateBackfillCache(user.id);
  revalidatePath("/");
  revalidatePath("/activities");
  return { ok: true };
}
