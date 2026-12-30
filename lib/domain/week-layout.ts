// ---------------------------------------------------------------------------
// week-layout — pure layout for the shared Week view (WeekBoard): buckets a
// week's occurrences by day, sorts them, and assigns multi-day events to lanes.
// ---------------------------------------------------------------------------

import { addDays, differenceInCalendarDays, format } from "date-fns";

import type { OccurrenceStatus } from "@/lib/domain/calendar-view";
import type { Slot } from "@/lib/domain/day-hours";

export type WeekItem = {
  id: string;
  date: string;
  activityId: string;
  name: string;
  /** First scheduled time, "HH:MM", or null. */
  time: string | null;
  /** Every time it has that day (see `timesOn`). */
  slots: Slot[];
  tags: string[];
  status: OccurrenceStatus;
  priority: number;
  /** The one thing marked as the priority: first on its day, and highlighted. */
  top?: boolean;
  /** Set only for multi-day events. */
  spanStart?: string;
  spanEnd?: string;
  /** Filled in by layoutWeek: "Day 2 of 4". */
  spanLabel?: string;
};

export type WeekSpan = {
  item: WeekItem;
  startCol: number;
  endCol: number;
  continuesLeft: boolean;
  continuesRight: boolean;
  lane: number;
};

/** Multi-day fields for an activity: a "Once" that ends after it starts. */
export function spanFields(
  rhythmType: string,
  start: string | null,
  end: string | null
): Pick<WeekItem, "spanStart" | "spanEnd"> {
  return rhythmType === "single" && start && end && end > start
    ? { spanStart: start, spanEnd: end }
    : {};
}

export function weekStatus(status: string): OccurrenceStatus {
  return status === "completed" || status === "missed" ? status : "pending";
}

function compare(a: WeekItem, b: WeekItem): number {
  // Multi-day events first (stable by start, so they keep their order).
  if (!!a.spanStart !== !!b.spanStart) return a.spanStart ? -1 : 1;
  if (a.spanStart && b.spanStart) {
    return (
      a.spanStart.localeCompare(b.spanStart) || a.activityId.localeCompare(b.activityId)
    );
  }
  if (!!a.top !== !!b.top) return a.top ? -1 : 1;
  // Then time of day (untimed last), pending before done, priority, name.
  const ta = a.time ?? "99:99";
  const tb = b.time ?? "99:99";
  if (ta !== tb) return ta.localeCompare(tb);
  if (a.status !== b.status) {
    if (a.status === "pending") return -1;
    if (b.status === "pending") return 1;
  }
  return a.priority - b.priority || a.name.localeCompare(b.name);
}

export function layoutWeek(
  weekStart: string,
  items: WeekItem[]
): {
  days: Array<{ date: string; items: WeekItem[] }>;
  spans: WeekSpan[];
  laneCount: number;
} {
  const start = toDate(weekStart);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = format(addDays(start, i), "yyyy-MM-dd");
    return {
      date,
      items: items
        .filter((it) => it.date === date)
        .map((it) => (it.spanStart ? { ...it, spanLabel: labelSpan(it) } : it))
        .sort(compare),
    };
  });

  const agg = new Map<string, WeekSpan>();
  days.forEach((d, col) => {
    for (const it of d.items) {
      if (!it.spanStart || !it.spanEnd) continue;
      const ex = agg.get(it.activityId);
      if (ex) ex.endCol = col;
      else
        agg.set(it.activityId, {
          item: it,
          startCol: col,
          endCol: col,
          continuesLeft: it.spanStart < days[0].date,
          continuesRight: it.spanEnd > days[6].date,
          lane: 0,
        });
    }
  });
  const laneEnds: number[] = [];
  const spans = [...agg.values()].sort(
    (a, b) => a.startCol - b.startCol || a.endCol - b.endCol
  );
  for (const s of spans) {
    const free = laneEnds.findIndex((end) => end < s.startCol);
    s.lane = free === -1 ? laneEnds.length : free;
    laneEnds[s.lane] = s.endCol;
  }
  return { days, spans, laneCount: laneEnds.length };
}

function labelSpan(it: WeekItem): string {
  const s = toDate(it.spanStart!);
  const n = differenceInCalendarDays(toDate(it.date), s) + 1;
  const total = differenceInCalendarDays(toDate(it.spanEnd!), s) + 1;
  return `Day ${n} of ${total}`;
}

function toDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}
