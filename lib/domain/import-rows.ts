// Events from another calendar → the rows Mission saves (pure).

import { FILLED_AHEAD } from "@/lib/domain/day-window";
import type { ImportEvent } from "@/lib/domain/ics-import";
import { generateInstances } from "@/lib/domain/rhythms";

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const least = (a: string, b: string | null) => (b && b < a ? b : a);

export function daysFor(e: ImportEvent): string[] {
  if (e.rhythm.type === "single") {
    const to = least(addDays(e.start, 366), e.end && e.end > e.start ? e.end : e.start);
    return generateInstances({ type: "daily" }, { from: e.start, to }).map((i) => i.scheduledFor);
  }
  // Past the last day it doesn't happen, or topping up would put that day back.
  const lastSkip = e.skip.at(-1);
  const step = e.rhythm.type === "interval" ? e.rhythm.days : 7;
  const filled = addDays(e.start, FILLED_AHEAD);
  const past = lastSkip ? addDays(lastSkip, step) : filled;
  const skip = new Set(e.skip);
  return generateInstances(e.rhythm, { from: e.start, to: least(past > filled ? past : filled, e.end) }, { anchor: e.start })
    .map((i) => i.scheduledFor)
    .filter((d) => !skip.has(d));
}

/** `today` in the person's own time zone: what was over by then comes in completed. */
export function importRows(events: ImportEvent[], userId: string, newId: () => string, today: string) {
  const rows = events.map((e) => ({ e, id: newId() }));
  return {
    activities: rows.map(({ e, id }) => ({
      id,
      user_id: userId,
      name: e.name,
      notes: e.notes,
      rhythm: e.rhythm,
      start_date: e.start,
      end_date: e.end,
      scheduled_times: e.time ? [e.time] : [],
      scheduled_end_times: e.time && e.endTime ? [e.endTime] : [],
      import_uid: e.uid,
    })),
    instances: rows.flatMap(({ e, id }) =>
      daysFor(e).map((d) => ({
        activity_id: id,
        scheduled_for: d,
        status: d < today ? ("completed" as const) : ("pending" as const),
        tags: [] as string[],
      }))
    ),
  };
}
