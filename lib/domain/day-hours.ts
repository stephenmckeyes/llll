// ---------------------------------------------------------------------------
// The math behind the calendar's Hours view (Day and Week) and overlap notices:
// which times an occurrence has on a day, which hours to draw, and how to lay
// out things that overlap. Minutes count from midnight.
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
/** The hours always drawn, so a free day still looks like a day. */
const DAY_FROM = 6;
const DAY_TO = 22;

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

/** Side-by-side lanes for things that overlap: `lanes` is how many their group needs.
 *  `atLeast` is how many minutes the shortest block takes up on screen, so two short
 *  things in a row don't cover each other. */
export function layoutLanes<T>(
  items: ReadonlyArray<HourItem<T>>,
  atLeast = 0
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
    ends[lane] = Math.max(at[1], at[0] + atLeast);
    const placed = { item, from: at[0], to: at[1], lane, lanes: 1 };
    group.push(placed);
    out.push(placed);
  }
  close();
  return out;
}

/** The hours a grid draws: 6 AM to 10 PM, and further when something (or now) is outside that. */
export function gridHours(slots: ReadonlyArray<Slot>, now: number | null = null): [number, number] {
  let from = DAY_FROM;
  let to = DAY_TO;
  for (const s of slots) {
    const [a, b] = bounds(s);
    from = Math.min(from, Math.floor(a / 60));
    to = Math.max(to, Math.ceil(b / 60));
  }
  if (now !== null) {
    from = Math.min(from, Math.floor(now / 60));
    to = Math.max(to, Math.floor(now / 60) + 1);
  }
  return [from, to];
}

/** The empty stretches between `from` and `to`, at least `atLeast` minutes long. */
export function freeGaps(
  slots: ReadonlyArray<Slot>,
  from: number,
  to: number,
  atLeast = 60
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let free = from;
  for (const [a, b] of slots.map(bounds).sort((x, y) => x[0] - y[0])) {
    if (Math.min(a, to) - free >= atLeast) out.push([free, Math.min(a, to)]);
    free = Math.max(free, b);
  }
  if (to - free >= atLeast) out.push([free, to]);
  return out;
}

/** "3h", "1.5h": a length to the half hour, for small spaces. */
export const shortHours = (minutes: number): string => `${Math.floor(minutes / 30) / 2}h`;

export type Clash = { from: number; to: number; count: number };

/** The stretches where two or more things are on at once, and the most there are. */
export function clashes<T>(items: ReadonlyArray<HourItem<T>>): Clash[] {
  const edges = items
    .filter((i) => !i.quiet)
    .flatMap((i) => {
      const [a, b] = bounds(i);
      return b > a ? [[a, 1], [b, -1]] : [];
    })
    // Something that ends at 9 and something that starts at 9 don't clash.
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out: Clash[] = [];
  let on = 0;
  for (const [at, step] of edges) {
    const last = out.at(-1);
    if (on >= 2 && last) last.to = at;
    on += step;
    if (on < 2) continue;
    // One after another without a break is one stretch.
    if (last && last.to === at) last.count = Math.max(last.count, on);
    else if (step > 0) out.push({ from: at, to: at, count: on });
  }
  return out;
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
