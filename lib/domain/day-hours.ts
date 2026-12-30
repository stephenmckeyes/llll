// ---------------------------------------------------------------------------
// The math behind the calendar's Hours view (Day and Week) and overlap notices:
// which times an occurrence has on a day, the gaps between things, and how to
// lay out things that overlap. Minutes count from midnight.
// ---------------------------------------------------------------------------

/** A time someone chose for one occurrence on one day (migration 0126). */
export type Planned = { on: string; start: string; end: string };
export type Slot = { start: string; end: string };

/** The planned time on the day it was planned for, else the activity's usual times. */
export function timesOn(
  o: {
    planned?: Planned | null;
    activity: { scheduled_times: string[] | null; scheduled_end_times?: string[] | null };
  },
  day: string
): Slot[] {
  if (o.planned?.on === day) return [{ start: o.planned.start, end: o.planned.end }];
  return (o.activity.scheduled_times ?? []).map((start, i) => ({
    start,
    end: o.activity.scheduled_end_times?.[i] ?? "",
  }));
}

/** An activity_instances row's planned time, or null. */
export function plannedFrom(row: {
  planned_on?: string | null;
  planned_time?: string | null;
  planned_end_time?: string | null;
}): Planned | null {
  return row.planned_on && row.planned_time
    ? { on: row.planned_on, start: row.planned_time, end: row.planned_end_time ?? "" }
    : null;
}

export const DAY = 24 * 60;
/** How long something with no end time is taken to last. */
const NO_END = 30;
/** Gaps worth pointing out: at least an hour, between 6 AM and 10 PM. */
const MIN_GAP = 60;
const FREE_FROM = 6 * 60;
const FREE_TO = 22 * 60;

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
}

export function toHhmm(minutes: number): string {
  const m = Math.max(0, Math.min(DAY - 1, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** The time `minutes` later, going round past midnight. */
export function endAfter(start: string, minutes: number): string {
  return toHhmm((toMinutes(start) + minutes) % DAY);
}

/** Start and end in minutes. Something that ends past midnight fills the rest of the day. */
export function bounds(s: Slot): [number, number] {
  const start = toMinutes(s.start);
  if (!s.end) return [start, Math.min(DAY, start + NO_END)];
  const end = toMinutes(s.end);
  return [start, end <= start ? DAY : end];
}

export type HourItem<T> = Slot & {
  key: string;
  data: T;
  /** Finished, missed, or a later time of the same thing: takes up time, can't clash. */
  quiet?: boolean;
};

export type HourPart<T> =
  | { kind: "item"; item: HourItem<T>; minutes: number; now: boolean; overlaps: HourItem<T> | null }
  | { kind: "now"; at: number }
  /** `to` is null for the rest of the day. */
  | { kind: "free"; from: number; to: number | null };

/** A day in order: things, the gaps between them (`free`), and where now falls. */
export function layoutDay<T>(
  items: ReadonlyArray<HourItem<T>>,
  { now, free }: { now: number | null; free: boolean }
): HourPart<T>[] {
  const sorted = items
    .map((item) => ({ item, at: bounds(item) }))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  if (sorted.length === 0) return [];
  const isNow = (at: [number, number]) => now !== null && at[0] <= now && now < at[1];
  let nowPlaced = now === null || sorted.some((s) => isNow(s.at));

  const parts: HourPart<T>[] = [];
  let busyTo: number | null = null;
  // Gaps count from now on today: an hour that's gone isn't free.
  const gap = (to: number | null) => {
    if (!free || (busyTo === null && now === null)) return;
    const from = Math.max(busyTo ?? 0, now ?? 0, FREE_FROM);
    if (Math.min(to ?? DAY, FREE_TO) - from >= MIN_GAP) parts.push({ kind: "free", from, to });
  };

  let last: { item: HourItem<T>; end: number } | null = null;
  for (const { item, at } of sorted) {
    if (!nowPlaced && now! < at[0]) {
      parts.push({ kind: "now", at: now! });
      nowPlaced = true;
    }
    if (busyTo === null || at[0] > busyTo) gap(at[0]);
    parts.push({
      kind: "item",
      item,
      minutes: at[1] - at[0],
      now: isNow(at),
      overlaps: !item.quiet && last && last.end > at[0] ? last.item : null,
    });
    if (!item.quiet && (!last || at[1] > last.end)) last = { item, end: at[1] };
    busyTo = Math.max(busyTo ?? 0, at[1]);
  }
  if (!nowPlaced) parts.push({ kind: "now", at: now! });
  gap(null);
  return parts;
}

/** Side-by-side lanes for things that overlap: `lanes` is how many their group needs. */
export function layoutLanes<T>(
  items: ReadonlyArray<HourItem<T>>
): Array<{ item: HourItem<T>; from: number; to: number; lane: number; lanes: number }> {
  const out: Array<{ item: HourItem<T>; from: number; to: number; lane: number; lanes: number }> = [];
  let group: typeof out = [];
  let ends: number[] = [];
  const close = () => {
    for (const g of group) g.lanes = ends.length;
    group = [];
    ends = [];
  };
  const sorted = items
    .map((item) => ({ item, at: bounds(item) }))
    .sort((a, b) => a.at[0] - b.at[0] || b.at[1] - a.at[1]);
  for (const { item, at } of sorted) {
    if (ends.length > 0 && at[0] >= Math.max(...ends)) close();
    let lane = ends.findIndex((e) => e <= at[0]);
    if (lane < 0) lane = ends.push(0) - 1;
    ends[lane] = at[1];
    const placed = { item, from: at[0], to: at[1], lane, lanes: 1 };
    group.push(placed);
    out.push(placed);
  }
  close();
  return out;
}

/** Whole hours that hold everything in a week, at least eight of them. */
export function hourRange(slots: ReadonlyArray<Slot>): [number, number] {
  if (slots.length === 0) return [8, 20];
  let from = 24;
  let to = 0;
  for (const s of slots) {
    const [a, b] = bounds(s);
    from = Math.min(from, Math.floor(a / 60));
    to = Math.max(to, Math.ceil(b / 60));
  }
  if (to - from < 8) {
    to = Math.min(24, from + 8);
    from = Math.max(0, to - 8);
  }
  return [from, to];
}

/** Every pair that overlaps. */
export function findOverlaps<T>(
  items: ReadonlyArray<HourItem<T>>
): Array<{ a: HourItem<T>; b: HourItem<T> }> {
  const sorted = [...items].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const out: Array<{ a: HourItem<T>; b: HourItem<T> }> = [];
  sorted.forEach((a, i) => {
    const [, end] = bounds(a);
    for (const b of sorted.slice(i + 1)) {
      if (toMinutes(b.start) >= end) break;
      out.push({ a, b });
    }
  });
  return out;
}
