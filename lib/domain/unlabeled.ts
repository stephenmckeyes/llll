// Past days nobody marked complete or missed, grouped for the reminders list.

import type { Rhythm } from "@/lib/validators/rhythm";

import { isPastDuePending, unlabeledLandingDay } from "./frequency-period";

export type PendingRow = { id: string; activity_id: string; scheduled_for: string };

/** Days a "start fresh" leaves alone. */
export const FRESH_DAYS = 7;

function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Overdue rows of repeating activities whose day (or period) ended over a week ago. */
export function oldUnlabeled<T extends PendingRow>(rows: T[], rhythms: Map<string, Rhythm>, today: string): T[] {
  const limit = daysBefore(today, FRESH_DAYS);
  return rows.filter((r) => {
    const rhythm = rhythms.get(r.activity_id);
    if (!rhythm || rhythm.type === "single") return false;
    return isPastDuePending(r.scheduled_for, rhythm, today) && unlabeledLandingDay(r.scheduled_for, rhythm) < limit;
  });
}

export type OverdueGroup = { activityId: string; count: number; oldest: string };

/** One line per activity, most recent first. */
export function groupOverdue(rows: PendingRow[], rhythms: Map<string, Rhythm>, today: string): OverdueGroup[] {
  const groups = new Map<string, OverdueGroup & { newest: string }>();
  for (const r of rows) {
    const rhythm = rhythms.get(r.activity_id);
    if (!rhythm || !isPastDuePending(r.scheduled_for, rhythm, today)) continue;
    const day = unlabeledLandingDay(r.scheduled_for, rhythm);
    const g = groups.get(r.activity_id);
    if (!g) groups.set(r.activity_id, { activityId: r.activity_id, count: 1, oldest: day, newest: day });
    else {
      g.count++;
      if (day < g.oldest) g.oldest = day;
      if (day > g.newest) g.newest = day;
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.newest.localeCompare(a.newest) || a.count - b.count)
    .map(({ activityId, count, oldest }) => ({ activityId, count, oldest }));
}
