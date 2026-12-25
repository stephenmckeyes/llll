// ---------------------------------------------------------------------------
// Reviews — pure math. Turns the raw rows of a period and the one before it
// (get_review_data, migration 0103) into the numbers the slides show. Nothing
// is stored; sections with no data come back empty and get no slide.
//
// What counts: a completed or missed occurrence always does. An unmarked one
// counts against you only when it's really overdue (its day — or, for "3× a
// week", its whole period — is over) and the activity expects a verdict.
// ---------------------------------------------------------------------------

import {
  addDays,
  addMonths,
  addYears,
  endOfMonth,
  format,
  getDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";

import { asCompletionEntry, metricValue, scaleBounds, summarizeWorkout } from "@/lib/domain/entries";
import { isPastDuePending } from "@/lib/domain/frequency-period";
import { XP_PER_COMPLETION, levelFromXp } from "@/lib/domain/levels";
import type { Rhythm } from "@/lib/validators/rhythm";

export const CADENCES = ["week", "month", "quarter", "half", "year"] as const;
export type Cadence = (typeof CADENCES)[number];

export const CADENCE_LABEL: Record<Cadence, string> = {
  week: "Weekly",
  month: "Monthly",
  quarter: "Quarterly",
  half: "Half-year",
  year: "Yearly",
};

export function isCadence(v: unknown): v is Cadence {
  return typeof v === "string" && (CADENCES as readonly string[]).includes(v);
}

// ---- Periods ------------------------------------------------------------------

export type Period = { cadence: Cadence; start: string; end: string };

const MONTHS: Record<Exclude<Cadence, "week">, number> = { month: 1, quarter: 3, half: 6, year: 12 };

export const ymd = (d: Date) => format(d, "yyyy-MM-dd");
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** The calendar-aligned period containing a day (weeks run Mon–Sun). */
export function periodOf(cadence: Cadence, day: string): Period {
  const d = parseYmd(day);
  if (cadence === "week") {
    const s = startOfWeek(d, { weekStartsOn: 1 });
    return { cadence, start: ymd(s), end: ymd(addDays(s, 6)) };
  }
  const n = MONTHS[cadence];
  const s = new Date(d.getFullYear(), Math.floor(d.getMonth() / n) * n, 1);
  return { cadence, start: ymd(s), end: ymd(addDays(addMonths(s, n), -1)) };
}

export function previousPeriod(p: Period): Period {
  return periodOf(p.cadence, ymd(addDays(parseYmd(p.start), -1)));
}

export function periodLabel(p: Period): string {
  const s = parseYmd(p.start);
  const e = parseYmd(p.end);
  switch (p.cadence) {
    case "week":
      return `${format(s, "MMM d")} – ${format(e, s.getMonth() === e.getMonth() ? "d, yyyy" : "MMM d, yyyy")}`;
    case "month":
      return format(s, "MMMM yyyy");
    case "quarter":
      return `Q${s.getMonth() / 3 + 1} ${s.getFullYear()}`;
    case "half":
      return `${format(s, "MMM")} – ${format(e, "MMM yyyy")}`;
    case "year":
      return String(s.getFullYear());
  }
}

// ---- Input --------------------------------------------------------------------

export type ReviewData = {
  activities: Array<{
    id: string;
    name: string;
    rhythm: Rhythm;
    startDate: string;
    mode: string;
    goalTarget: number | null;
    goalPeriod: string | null;
    goalMetric: string | null;
  }>;
  /** [activityId, date, status, tags] */
  rows: Array<[string, string, string, string[] | null]>;
  entries: Array<{ activityId: string; date: string; entry: unknown }>;
  skills: Array<{ tag: string; before: number; after: number }>;
  adventures: Array<{ name: string; date: string }>;
};

// ---- Output -------------------------------------------------------------------

export type Tally = { done: number; planned: number };
export type Bar = Tally & { label: string };
export type ActivityLine = Tally & { id: string; name: string; prevRate: number | null };
export type NumberLine = {
  key: string;
  activity: string;
  title: string;
  kind: "best" | "total" | "average";
  unit: string;
  value: number;
  prev: number | null;
};

export type Review = {
  period: Period;
  /** Still running: numbers are "so far". */
  open: boolean;
  total: Tally & {
    missed: number;
    unmarked: number;
    prev: Tally | null;
    activeDays: number;
    /** Days where everything planned got done. */
    fullDays: number;
    days: number;
  };
  /** Week: Mon–Sun. Month / quarter: by week. Longer: by month. */
  trend: { by: "day" | "week" | "month"; bars: Bar[] };
  /** Mon–Sun totals; empty for a weekly review (same as trend). */
  weekdays: Bar[];
  strongest: ActivityLine[];
  slipping: ActivityLine[];
  tags: Array<{ name: string; done: number; prev: number }>;
  numbers: NumberLine[];
  goals: Array<{ id: string; name: string; hit: number; of: number; per: "week" | "month" }>;
  levels: Array<{ tag: string; from: number; to: number }>;
  adventures: Array<{ name: string; date: string }>;
};

export const rateOf = (t: Tally): number | null =>
  t.planned === 0 ? null : Math.round((t.done / t.planned) * 100);

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Below this many planned, a rate says little — left out of best / slipping. */
const MIN_PLANNED: Record<Cadence, number> = { week: 2, month: 3, quarter: 5, half: 8, year: 10 };
const SLIP_POINTS = 10;

export function buildReview(data: ReviewData, period: Period, today: string): Review {
  const acts = new Map(data.activities.map((a) => [a.id, a]));
  const inPeriod = (d: string) => d >= period.start && d <= period.end;

  type Row = { activityId: string; date: string; result: "done" | "missed" | "unmarked"; tags: string[] };
  const now: Row[] = [];
  const before: Row[] = [];
  for (const [activityId, date, status, tags] of data.rows) {
    const a = acts.get(activityId);
    if (!a) continue;
    let result: Row["result"];
    if (status === "completed") result = "done";
    else if (status === "missed") result = "missed";
    else if (a.mode === "mark" && isPastDuePending(date, a.rhythm, today)) result = "unmarked";
    else continue;
    (inPeriod(date) ? now : before).push({ activityId, date, result, tags: tags ?? [] });
  }

  const tally = (rows: Row[]): Tally => ({
    done: rows.filter((r) => r.result === "done").length,
    planned: rows.length,
  });

  // Overall
  const byDay = group(now, (r) => r.date);
  const doneDays = [...byDay.values()].filter((rs) => rs.some((r) => r.result === "done"));
  const lastDay = today < period.end ? today : period.end;
  const total: Review["total"] = {
    ...tally(now),
    missed: now.filter((r) => r.result === "missed").length,
    unmarked: now.filter((r) => r.result === "unmarked").length,
    prev: before.length > 0 ? tally(before) : null,
    activeDays: doneDays.length,
    fullDays: doneDays.filter((rs) => rs.every((r) => r.result === "done")).length,
    days: Math.max(
      1,
      Math.round((+parseYmd(lastDay) - +parseYmd(period.start)) / 86_400_000) + 1
    ),
  };

  // Trend + weekday pattern
  const by = period.cadence === "week" ? "day" : period.cadence === "month" || period.cadence === "quarter" ? "week" : "month";
  const trend: Review["trend"] = {
    by,
    bars: buckets(period, by).map((b) => ({
      label: b.label,
      ...tally(now.filter((r) => r.date >= b.from && r.date <= b.to)),
    })),
  };
  const weekdays =
    period.cadence === "week"
      ? []
      : WEEKDAYS.map((label, i) => ({
          label,
          ...tally(now.filter((r) => (getDay(parseYmd(r.date)) + 6) % 7 === i)),
        }));

  // Activities
  const beforeByAct = group(before, (r) => r.activityId);
  const min = MIN_PLANNED[period.cadence];
  const lines: ActivityLine[] = [...group(now, (r) => r.activityId).entries()]
    .map(([id, rows]) => {
      const prev = beforeByAct.get(id) ?? [];
      return {
        id,
        name: acts.get(id)!.name,
        ...tally(rows),
        prevRate: prev.length >= min ? rateOf(tally(prev)) : null,
      };
    })
    .filter((l) => l.planned >= min);
  const drop = (l: ActivityLine) => (l.prevRate === null ? 0 : l.prevRate - rateOf(l)!);
  const strongest = lines
    .filter((l) => rateOf(l)! >= 70 && drop(l) < SLIP_POINTS)
    .sort((a, b) => rateOf(b)! - rateOf(a)! || b.done - a.done || a.name.localeCompare(b.name))
    .slice(0, 5);
  const slipping = lines
    .filter((l) => drop(l) >= SLIP_POINTS || rateOf(l)! < 50)
    .sort((a, b) => drop(b) - drop(a) || rateOf(a)! - rateOf(b)! || a.name.localeCompare(b.name))
    .slice(0, 5);

  // Tags
  const countTags = (rows: Row[]) => {
    const m = new Map<string, number>();
    for (const r of rows) {
      if (r.result === "done") for (const t of new Set(r.tags)) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return m;
  };
  const tagsNow = countTags(now);
  const tagsBefore = countTags(before);
  const tags = [...tagsNow.entries()]
    .map(([name, done]) => ({ name, done, prev: tagsBefore.get(name) ?? 0 }))
    .sort((a, b) => b.done - a.done || a.name.localeCompare(b.name))
    .slice(0, 8);

  return {
    period,
    open: today <= period.end,
    total,
    trend,
    weekdays,
    strongest,
    slipping,
    tags,
    numbers: buildNumbers(data, acts, inPeriod),
    goals: buildGoals(data, period, today),
    levels: data.skills
      .map((s) => ({
        tag: s.tag,
        from: levelFromXp(s.before * XP_PER_COMPLETION).level,
        to: levelFromXp(s.after * XP_PER_COMPLETION).level,
      }))
      .filter((l) => l.to > l.from)
      .sort((a, b) => b.to - b.from - (a.to - a.from) || b.to - a.to || a.tag.localeCompare(b.tag))
      .slice(0, 6),
    adventures: data.adventures.slice(0, 8),
  };
}

function group<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

function buckets(p: Period, by: "day" | "week" | "month") {
  const out: Array<{ label: string; from: string; to: string }> = [];
  let d = parseYmd(p.start);
  const end = parseYmd(p.end);
  while (d <= end) {
    let to: Date;
    let label: string;
    if (by === "day") {
      to = d;
      label = format(d, "EEE");
    } else if (by === "week") {
      to = addDays(startOfWeek(d, { weekStartsOn: 1 }), 6);
      label = format(d, "MMM d");
    } else {
      to = endOfMonth(startOfMonth(d));
      label = format(d, "MMM");
    }
    if (to > end) to = end;
    out.push({ label, from: ymd(d), to: ymd(to) });
    d = addDays(to, 1);
  }
  return out;
}

// ---- Logged numbers -------------------------------------------------------------

function buildNumbers(
  data: ReviewData,
  acts: Map<string, ReviewData["activities"][number]>,
  inPeriod: (d: string) => boolean
): NumberLine[] {
  type Acc = Omit<NumberLine, "value" | "prev"> & { now: number[]; before: number[]; last: string };
  const m = new Map<string, Acc>();
  const add = (
    date: string,
    line: Omit<NumberLine, "value" | "prev">,
    value: number
  ) => {
    const a = m.get(line.key) ?? { ...line, now: [], before: [], last: "" };
    if (date >= a.last) Object.assign(a, line, { last: date }); // latest wording wins
    (inPeriod(date) ? a.now : a.before).push(value);
    m.set(line.key, a);
  };

  for (const e of data.entries) {
    const activity = acts.get(e.activityId)?.name;
    const entry = asCompletionEntry(e.entry);
    if (!activity || !entry) continue;
    if (entry.kind === "workout") {
      for (const r of summarizeWorkout(entry)) {
        if (r.setsDone === 0) continue;
        const weighted = r.topWeight !== null && r.topWeight > 0;
        add(
          e.date,
          {
            key: `${e.activityId}:${r.exercise.id}:${weighted ? "w" : "v"}`,
            activity,
            title: r.exercise.name || "Exercise",
            kind: weighted ? "best" : "total",
            unit: weighted ? entry.plan.unit : r.exercise.measure === "seconds" ? "s" : "reps",
          },
          weighted ? r.topWeight! : r.totalValue
        );
      }
    } else {
      for (const f of entry.schema.fields) {
        const v = entry.answers[f.id];
        if (typeof v !== "number" || !Number.isFinite(v)) continue;
        if (f.type !== "number" && f.type !== "duration" && f.type !== "scale") continue;
        add(
          e.date,
          {
            key: `${e.activityId}:${f.id}`,
            activity,
            title: f.label,
            kind: f.type === "scale" ? "average" : "total",
            unit: f.type === "scale" ? `/ ${scaleBounds(f).max}` : f.type === "duration" ? "min" : f.unit ?? "",
          },
          v
        );
      }
    }
  }

  const reduce = (kind: NumberLine["kind"], vs: number[]) => {
    const sum = vs.reduce((x, y) => x + y, 0);
    const v = kind === "best" ? Math.max(...vs) : kind === "total" ? sum : sum / vs.length;
    return Math.round(v * 10) / 10;
  };
  return [...m.values()]
    .filter((a) => a.now.length > 0)
    .sort((a, b) => b.now.length - a.now.length || a.title.localeCompare(b.title))
    .slice(0, 8)
    .map((a) => ({
      key: a.key,
      activity: a.activity,
      title: a.title,
      kind: a.kind,
      unit: a.unit,
      value: reduce(a.kind, a.now),
      prev: a.before.length > 0 ? reduce(a.kind, a.before) : null,
    }));
}

// ---- Goals ----------------------------------------------------------------------

/** Weekly / monthly goals: how many of the weeks (months) that finished inside
 *  the period met the target. */
function buildGoals(data: ReviewData, period: Period, today: string): Review["goals"] {
  const out: Review["goals"] = [];
  for (const a of data.activities) {
    if (!a.goalTarget || a.goalPeriod === "total") continue;
    const per = a.goalPeriod === "month" ? "month" : "week";
    let hit = 0;
    let of = 0;
    let p = periodOf(per, period.start);
    while (p.end <= period.end) {
      if (p.end < today && p.end >= a.startDate) {
        const inside = (d: string) => d >= p.start && d <= p.end;
        const got = a.goalMetric
          ? data.entries.reduce((sum, e) => {
              if (e.activityId !== a.id || !inside(e.date)) return sum;
              const entry = asCompletionEntry(e.entry);
              return sum + ((entry && metricValue(entry, a.goalMetric!)) ?? 0);
            }, 0)
          : data.rows.filter((r) => r[0] === a.id && r[2] === "completed" && inside(r[1])).length;
        of++;
        if (got >= a.goalTarget) hit++;
      }
      p = periodOf(per, ymd(addDays(parseYmd(p.end), 1)));
    }
    if (of > 0) out.push({ id: a.id, name: a.name, hit, of, per });
  }
  return out
    .sort((a, b) => b.hit / b.of - a.hit / a.of || b.of - a.of || a.name.localeCompare(b.name))
    .slice(0, 8);
}

// ---- Lists ----------------------------------------------------------------------

/** The current period, then finished ones back to `first` (newest first). */
export function listPeriods(cadence: Cadence, today: string, first: string, max: number): Period[] {
  const out: Period[] = [];
  let p = periodOf(cadence, today);
  while (out.length < max && p.end >= first) {
    out.push(p);
    p = previousPeriod(p);
  }
  return out;
}

/** Only calendar-aligned starts, not in the future and not absurdly old. */
export function parsePeriod(cadence: string, start: string, today: string): Period | null {
  if (!isCadence(cadence) || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const p = periodOf(cadence, start);
  if (p.start !== start || p.start > today) return null;
  if (p.start < ymd(addYears(parseYmd(today), -20))) return null;
  return p;
}
