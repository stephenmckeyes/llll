import { describe, expect, it } from "vitest";
import {
  buildReview, listPeriods, parsePeriod, periodLabel, periodOf, previousPeriod, rateOf, type ReviewData,
} from "@/lib/domain/reviews";

const act = (id: string, x: Partial<ReviewData["activities"][number]> = {}) => ({
  id, name: id, rhythm: { type: "daily" } as never, startDate: "2026-01-01", mode: "mark",
  ...x,
});
const base: ReviewData = { activities: [], rows: [], entries: [], adventures: [] };
const WEEK = periodOf("week", "2026-12-16"); // Dec 14–20

describe("periods", () => {
  it("aligns to the calendar", () => {
    expect(WEEK).toMatchObject({ start: "2026-12-14", end: "2026-12-20" });
    expect(periodOf("month", "2028-02-10").end).toBe("2028-02-29");
    expect(periodOf("quarter", "2026-12-16")).toMatchObject({ start: "2026-10-01", end: "2026-12-31" });
    expect(periodOf("half", "2026-06-30")).toMatchObject({ start: "2026-01-01", end: "2026-06-30" });
    expect(previousPeriod(periodOf("year", "2026-05-05")).start).toBe("2025-01-01");
    expect(previousPeriod(periodOf("month", "2026-01-15")).start).toBe("2025-12-01");
  });
  it("labels", () => {
    expect(periodLabel(WEEK)).toBe("Dec 14 – 20, 2026");
    expect(periodLabel(periodOf("week", "2026-12-30"))).toBe("Dec 28 – Jan 3, 2027");
    expect(periodLabel(periodOf("quarter", "2026-12-30"))).toBe("Q4 2026");
    expect(periodLabel(periodOf("half", "2026-12-30"))).toBe("Jul – Dec 2026");
  });
  it("rejects misaligned, future or junk periods", () => {
    expect(parsePeriod("week", "2026-12-15", "2026-12-24")).toBeNull();
    expect(parsePeriod("week", "2027-01-04", "2026-12-24")).toBeNull();
    expect(parsePeriod("decade", "2026-12-14", "2026-12-24")).toBeNull();
    expect(parsePeriod("week", "2026-12-14", "2026-12-24")).toEqual(WEEK);
  });
  it("lists back to the first day only", () => {
    expect(listPeriods("week", "2026-12-24", "2026-12-10", 9).map((p) => p.start)).toEqual([
      "2026-12-21", "2026-12-14", "2026-12-07",
    ]);
  });
});

describe("buildReview", () => {
  it("counts how often each thing was worth it, this period only", () => {
    const r = buildReview({
      ...base,
      activities: [act("run"), act("read")],
      rows: [
        ["run", "2026-12-14", "completed", [], true], ["run", "2026-12-15", "completed", [], false],
        ["run", "2026-12-08", "completed", [], true], ["read", "2026-12-15", "completed", [], true],
        ["read", "2026-12-16", "completed", [], null], ["read", "2026-12-17", "completed", []],
      ],
    }, WEEK, "2026-12-24");
    expect(r.glad).toEqual([
      { id: "read", name: "read", glad: 1, of: 1 },
      { id: "run", name: "run", glad: 1, of: 2 },
    ]);
  });
  it("counts done, missed and overdue; ignores auto and not-yet-due", () => {
    const r = buildReview({
      ...base,
      activities: [act("a"), act("auto", { mode: "auto" })],
      rows: [
        ["a", "2026-12-14", "completed", ["fit"]], ["a", "2026-12-15", "missed", []],
        ["a", "2026-12-16", "pending", []], ["auto", "2026-12-16", "pending", []],
        ["a", "2026-12-18", "pending", []],
        ["a", "2026-12-08", "completed", ["fit"]], ["a", "2026-12-09", "completed", ["fit"]],
      ],
    }, WEEK, "2026-12-18");
    expect(r.total).toMatchObject({ done: 1, planned: 3, missed: 1, unmarked: 1, activeDays: 1, fullDays: 1, days: 5 });
    expect(r.total.prev).toEqual({ done: 2, planned: 2 });
    expect(r.open).toBe(true);
    expect(r.trend.bars.map((b) => b.done)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(r.tags).toEqual([{ name: "fit", done: 1, prev: 2 }]);
    expect(r.slipping).toMatchObject([{ id: "a", done: 1, planned: 3, prevRate: 100 }]);
    expect(r.strongest).toEqual([]);
  });

  it("does not hold an unfinished weekly target against you", () => {
    const freq = act("f", { rhythm: { type: "frequency", count: 3, per: "week", period: "week" } as never });
    const rows: ReviewData["rows"] = [["f", "2026-12-14", "pending", []]];
    expect(buildReview({ ...base, activities: [freq], rows }, WEEK, "2026-12-18").total.planned).toBe(0);
    expect(buildReview({ ...base, activities: [freq], rows }, WEEK, "2026-12-21").total.planned).toBe(1);
  });

  it("reports workouts by best weight and forms by total / average, against last time", () => {
    const plan = { unit: "lb", exercises: [{ id: "x_1", name: "Bench", sets: 2, measure: "reps", target: 5, weight: 100, restSec: 60 }] };
    const w = (kg: number, done = true) => ({ kind: "workout", plan, startedAt: null, finishedAt: null,
      sets: [{ exerciseId: "x_1", set: 1, value: 5, weight: kg, done }] });
    const schema = { fields: [
      { id: "f_1", type: "number", label: "Distance", required: false, unit: "km" },
      { id: "f_2", type: "scale", label: "Mood", required: false, min: 1, max: 5 }] };
    const f = (km: number, mood: number) => ({ kind: "form", schema, answers: { f_1: km, f_2: mood } });
    const r = buildReview({
      ...base, activities: [act("lift"), act("run")],
      entries: [
        { activityId: "lift", date: "2026-12-15", entry: w(120) }, { activityId: "lift", date: "2026-12-17", entry: w(115) },
        { activityId: "lift", date: "2026-12-08", entry: w(110) },
        { activityId: "run", date: "2026-12-15", entry: f(5.2, 3) }, { activityId: "run", date: "2026-12-17", entry: f(4.1, 4) },
        { activityId: "lift", date: "2026-12-18", entry: { junk: true } },
      ],
    }, WEEK, "2026-12-24");
    const by = Object.fromEntries(r.numbers.map((n) => [n.title, n]));
    expect(by.Bench).toMatchObject({ kind: "best", value: 120, prev: 110, unit: "lb" });
    expect(by.Distance).toMatchObject({ kind: "total", value: 9.3, prev: null, unit: "km" });
    expect(by.Mood).toMatchObject({ kind: "average", value: 3.5, unit: "/ 5" });
  });

  it("adds up a month by week and by weekday", () => {
    const days = ["2026-11-03", "2026-11-04", "2026-11-10", "2026-11-17", "2026-11-18"];
    const r = buildReview({
      ...base, activities: [act("g")],
      rows: days.map((d) => ["g", d, "completed", []] as ReviewData["rows"][number]),
    }, periodOf("month", "2026-11-01"), "2026-12-24");
    expect(r.trend.bars.reduce((n, b) => n + b.done, 0)).toBe(5);
    expect(r.weekdays.map((b) => b.done)).toEqual([0, 3, 2, 0, 0, 0, 0]);
  });

  it("handles an empty period", () => {
    const r = buildReview(base, WEEK, "2026-12-24");
    expect(rateOf(r.total)).toBeNull();
    expect(r.total.prev).toBeNull();
  });
});

describe("workouts", () => {
  const run = (m: number, up = 0) => ({
    kind: "workout", startedAt: null, finishedAt: null,
    plan: { unit: "lb", distUnit: "mi", exercises: [{ id: "r", name: "Run", sets: 1, target: null, measure: "reps", weight: null, restSec: 0, type: "run", distanceM: m, climbM: up, packKg: null }] },
    sets: [{ exerciseId: "r", set: 1, value: null, weight: null, done: m > 0, ...(m > 0 ? { distanceM: m, climbM: up } : {}) }],
  });
  const review = (entries: Array<[string, unknown]>, x: Partial<ReviewData> = {}) =>
    buildReview({ ...base, activities: [act("run")], entries: entries.map(([date, entry]) => ({ activityId: "run", date, entry })), ...x }, WEEK, "2026-12-24");
  it("counts them by day, and adds up how far for each sport", () => {
    const t = review([["2026-12-14", run(5000, 100)], ["2026-12-16", run(8000, 50)], ["2026-12-16", run(2000)], ["2026-12-09", run(4000)], ["2026-12-17", run(0)]]).training!;
    expect(t).toMatchObject({ count: 3, prev: 1, days: 2 });
    expect(t.bars.map((b) => b.count)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    expect(t.far).toEqual([{ type: "run", distanceM: 15000, climbM: 150, prevM: 4000 }]);
  });
  it("isn't there without any, and compares with nothing when there was nothing before", () => {
    expect(review([["2026-12-09", run(4000)]]).training).toBeNull();
    expect(review([["2026-12-14", run(4000)]]).training!.prev).toBeNull();
    expect(review([["2026-12-14", run(4000)]], { rows: [["run", "2026-12-08", "completed", []]] }).training!.prev).toBe(0);
  });
  it("doesn't say how far twice", () => {
    expect(review([["2026-12-14", run(5000)]]).numbers).toEqual([]);
  });
});
