// Past days nobody marked complete or missed, for the catch-up page and the reminder that leads to it.

import type { Rhythm } from "@/lib/validators/rhythm";

import { isPastDuePending, unlabeledLandingDay } from "./frequency-period";

export type PendingRow = { id: string; activity_id: string; scheduled_for: string };

export type PastGroup = {
  activityId: string;
  /** One-time things need a decision each; the days of a repeating one can go together. */
  repeats: boolean;
  /** Oldest first. For "3 times a week", the last day of that week. */
  days: Array<{ id: string; day: string }>;
};

/** One group per activity: one-time things first (latest first), then what repeats (most days first). */
export function pastDays(rows: PendingRow[], rhythms: ReadonlyMap<string, Rhythm>, today: string): PastGroup[] {
  const groups = new Map<string, PastGroup>();
  for (const r of rows) {
    const rhythm = rhythms.get(r.activity_id);
    if (!rhythm || !isPastDuePending(r.scheduled_for, rhythm, today)) continue;
    const g = groups.get(r.activity_id) ?? { activityId: r.activity_id, repeats: rhythm.type !== "single", days: [] };
    g.days.push({ id: r.id, day: unlabeledLandingDay(r.scheduled_for, rhythm) });
    groups.set(r.activity_id, g);
  }
  for (const g of groups.values()) g.days.sort((a, b) => a.day.localeCompare(b.day));
  const last = (g: PastGroup) => g.days[g.days.length - 1].day;
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.repeats) - Number(b.repeats) ||
      (a.repeats ? b.days.length - a.days.length : 0) ||
      last(b).localeCompare(last(a))
  );
}
