// What a missed activity does next. The same for everything: it's pushed to tomorrow, or
// to today when the day that was missed is further back.

import type { Rhythm } from "@/lib/validators/rhythm";

export type AfterMiss =
  /** The activity itself moves to that day. */
  | { move: string }
  /** The day stays missed, and one more is added on that day. */
  | { makeUp: string }
  /** The day stays missed, and that's all. */
  | null;

export function afterMiss(
  activity: { rhythm: Rhythm; start_date: string; end_date: string | null },
  missedOn: string,
  today: string
): AfterMiss {
  const tomorrow = dayAfter(missedOn);
  const to = tomorrow > today ? tomorrow : today;
  switch (activity.rhythm.type) {
    case "single":
      // One day of a longer event can't move without the rest of it.
      return activity.end_date !== null && activity.end_date !== activity.start_date ? null : { move: to };
    // Daily is already on tomorrow, and "3 times a week" has the rest of its week.
    case "daily":
    case "frequency":
      return null;
    default:
      return { makeUp: to };
  }
}

function dayAfter(ymd: string): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}
