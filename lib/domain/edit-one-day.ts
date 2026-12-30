// ---------------------------------------------------------------------------
// Changing a repeating activity on just one day.
//
// A name, notes, where, day or time is kept on that day's own row. Anything else
// (reminders, what happens if missed, how it's completed, a form or workout) can
// only belong to an activity, so the day becomes an activity of its own.
// ---------------------------------------------------------------------------

import { sameValue, type ActivityColumns } from "./activity-form-data";
import { coerceCompletionMode } from "./completion-mode";
import { plannedFrom, timesOn } from "./day-hours";
import { normalizeReminder } from "@/lib/validators/reminder";
import { normalizeFrequencyPeriod, type Rhythm } from "@/lib/validators/rhythm";

export type Series = {
  name: string;
  notes: string | null;
  place: string | null;
  scheduled_times: string[];
  scheduled_end_times: string[] | null;
  reminders: Array<{ amount: number; unit: string }>;
  rollover_missed_days: boolean;
  completion_mode: string | null;
  entry_kind: string | null;
  entry_schema: unknown;
};

export type DayRow = {
  scheduled_for: string;
  name: string | null;
  notes: string | null;
  place: string | null;
  planned_on: string | null;
  planned_time: string | null;
  planned_end_time: string | null;
};

/** The columns to write on the day's row, or "own" when it has to become its own activity. */
export function oneDayChange(
  series: Series,
  day: DayRow,
  form: ActivityColumns,
  date: string
): Omit<DayRow, "scheduled_for"> | "own" {
  const differs =
    !sameValue(form.reminders.map(normalizeReminder), series.reminders.map(normalizeReminder)) ||
    form.rollover_missed_days !== series.rollover_missed_days ||
    form.completion_mode !== coerceCompletionMode(series.completion_mode) ||
    (form.entry_kind !== undefined &&
      ((form.entry_kind ?? null) !== (series.entry_kind ?? null) ||
        !sameValue(form.entry_schema, series.entry_schema)));
  if (differs) return "own";

  const usual = { scheduled_times: series.scheduled_times, scheduled_end_times: series.scheduled_end_times ?? [] };
  const slots = form.scheduled_times.map((start, i) => ({ start, end: form.scheduled_end_times[i] ?? "" }));
  const isUsual = sameValue(slots, timesOn({ activity: usual }, date));
  // One time can be set for the day. None (when it usually has one) or several can't.
  if (!isUsual && slots.length !== 1) return "own";

  // Same as every other day → nothing to keep. Emptied → "", which hides the usual one.
  const own = (typed: string | null | undefined, usually: string | null) =>
    typed === undefined || (typed ?? "") === (usually ?? "") ? null : (typed ?? "");
  return {
    name: own(form.name, series.name),
    notes: own(form.notes, series.notes),
    place: own(form.place, series.place),
    planned_on: isUsual ? null : date,
    planned_time: isUsual ? null : slots[0].start,
    planned_end_time: isUsual ? null : slots[0].end || null,
  };
}

/** What the form opens with for that one day. */
export function oneDayInitial(
  series: Pick<Series, "name" | "notes" | "scheduled_times"> & {
    place?: string | null;
    scheduled_end_times?: string[] | null;
  },
  day: DayRow
) {
  const slots = timesOn({ planned: plannedFrom(day), activity: series }, day.scheduled_for);
  return {
    name: day.name ?? series.name,
    notes: day.notes ?? series.notes,
    place: day.place ?? series.place ?? null,
    scheduled_times: slots.map((s) => s.start),
    scheduled_end_times: slots.map((s) => s.end),
    start_date: day.scheduled_for,
    end_date: day.scheduled_for,
  };
}

/** Whether one day of it can become its own activity. A target like "3 per week" counts
 *  several times together, and a group's activity reports back to the group. */
export function canSplitDay(a: { rhythm: Rhythm; linked_community_activity_id?: string | null }): boolean {
  return a.rhythm.type !== "frequency" && !a.linked_community_activity_id;
}

/** Whether two rhythms land on the same days. How many times a day doesn't matter. */
export function sameBeat(a: Rhythm, b: Rhythm): boolean {
  const beat = (r: Rhythm) => {
    if (r.type === "daily") return { every: 1, unit: "days" };
    if (r.type !== "frequency") return r;
    const { perCount, perUnit } = normalizeFrequencyPeriod(r);
    return { every: perCount, unit: perUnit };
  };
  return sameValue(beat(a), beat(b));
}
