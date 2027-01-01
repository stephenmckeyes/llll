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

/** On a day or two, the calendar itself is quicker than a page for it (user, Jan 1). */
const FEW_DAYS = 2;

export type UnlabeledInfo = {
  count: number;
  oldestDate: string | null;
  /** Each one, oldest first, while they're on a day or two. Null = on more days than that. */
  few: Array<{ id: string; day: string }> | null;
};

/** What the Unlabeled button needs to know. */
export function unlabeledInfo(rows: PendingRow[], rhythms: ReadonlyMap<string, Rhythm>, today: string): UnlabeledInfo {
  const all = pastDays(rows, rhythms, today)
    .flatMap((g) => g.days)
    .sort((a, b) => a.day.localeCompare(b.day));
  const few = new Set(all.map((x) => x.day)).size <= FEW_DAYS;
  return { count: all.length, oldestDate: all[0]?.day ?? null, few: few ? all : null };
}

/** The first one on the calendar, or the catch-up page once there are more days than that. */
export const unlabeledHref = ({ few, oldestDate }: Pick<UnlabeledInfo, "few" | "oldestDate">): string =>
  few && oldestDate ? `/?view=day&date=${oldestDate}` : "/catch-up";

/** The days before today in rows of seven that end yesterday, so a weekday keeps its column.
 *  Oldest first, back to `oldest`; the last row is the past week. */
export function weeksBack(today: string, oldest: string): string[][] {
  const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const weeks = [Array.from({ length: 7 }, (_, i) => day(i - 7))];
  while (weeks[0][0] > oldest && weeks.length < 600)
    weeks.unshift(Array.from({ length: 7 }, (_, i) => day(i - 7 * (weeks.length + 1))));
  return weeks;
}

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
