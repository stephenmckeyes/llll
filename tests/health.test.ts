import { describe, expect, it } from "vitest";

import {
  HABITS, addDaysTo, foodChanges, isFoodAnswers, lastWeek, middleTime, minutesAsleep, mondayOf, onTarget,
  sleepBeforeAfter, sleepChanges, sleepStatus, withinAnHour, type FoodAnswers, type HealthLog,
} from "@/lib/domain/health";

const today = "2026-03-02";
const week = lastWeek(today);
const night = (day: string, asleep: string, awake: string, rested: number | null = null): HealthLog => ({
  day, asleep, awake, rested, protein_g: null,
});
const answers = (n: number, over: FoodAnswers = {}): FoodAnswers => ({
  ...Object.fromEntries(HABITS.map((h) => [h.key, n])), ...over,
});

describe("sleep", () => {
  it("covers the 7 days ending today, over a month end", () => {
    expect(week).toEqual(["2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", today]);
  });
  it("measures a night before or after midnight", () => {
    expect(minutesAsleep({ asleep: "22:30", awake: "06:00" })).toBe(450);
    expect(minutesAsleep({ asleep: "00:15", awake: "07:15" })).toBe(420);
    expect(minutesAsleep({ asleep: "07:00", awake: "07:00" })).toBeNull();
  });
  it("handles times around midnight", () => {
    expect(withinAnHour(["23:40", "00:20", "00:40", "22:00"])).toBe(3);
    expect(middleTime(["23:30", "00:30", "22:00"], "noon")).toBe("23:30");
    expect(middleTime(["06:00", "07:00", "09:00"], "midnight")).toBe("07:00");
  });
  it("leaves days with nothing logged out instead of failing them", () => {
    expect(sleepStatus([], week)).toBeNull();
    const s = sleepStatus([night(week[0], "23:00", "06:30", 4), night(week[6], "23:30", "05:30", 3)], week)!;
    expect(s.days.map((d) => d.met)).toEqual([true, null, null, null, null, null, false]);
    expect(s.averageMin).toBe(405);
    expect(s.measures.map((m) => [m.key, m.met])).toEqual([["enough", false], ["regular", true], ["rested", false]]);
  });
  it("suggests nothing until four nights, then the weakest measure first", () => {
    const short = week.slice(0, 4).map((d) => night(d, "00:00", "06:00", 3));
    expect(sleepChanges(short.slice(0, 3), today)).toEqual([]);
    expect(sleepChanges(short, today).map((c) => [c.kind, c.time])).toEqual([["earlier", "23:30"]]);
    const irregular = ["05:00", "09:00", "07:00", "11:00"].map((w, i) => night(week[i], "22:00", w, 5));
    expect(sleepChanges(irregular, today).map((c) => c.kind)).toEqual(["same_wake"]);
    const tired = week.slice(0, 5).map((d) => night(d, "22:00", "06:30", 2));
    expect(sleepChanges(tired, today).map((c) => c.kind)).toEqual(["out_of_bed"]);
    const good = week.map((d) => night(d, "22:00", "06:30", 5));
    expect(sleepChanges(good, today)).toEqual([]);
  });
  it("compares before with during, and only with enough nights on both sides", () => {
    const c = { start_day: "2026-02-10", end_day: "2026-02-23" };
    const before = [-3, -2, -1, 0].map((n) => night(addDaysTo(c.start_day, n), "00:00", "06:00"));
    const after = [1, 2, 3, 4].map((n) => night(addDaysTo(c.start_day, n), "23:00", "06:30"));
    const r = sleepBeforeAfter([...before, ...after], c)!;
    expect([r.before.averageMin, r.after.averageMin]).toEqual([360, 450]);
    expect(sleepBeforeAfter([...before, ...after.slice(1)], c)).toBeNull();
  });
});

describe("food habits", () => {
  it("knows the week's Monday", () => {
    expect(mondayOf("2026-03-02")).toBe("2026-03-02");
    expect(mondayOf("2026-03-01")).toBe("2026-02-23");
  });
  it("needs every habit answered", () => {
    expect(isFoodAnswers(answers(1))).toBe(true);
    expect(isFoodAnswers({ vegetables: 2 })).toBe(false);
    expect(isFoodAnswers(answers(3))).toBe(false);
    expect(isFoodAnswers({ ...answers(1), extra: 1 })).toBe(false);
  });
  it("suggests the habit furthest off, and nothing when all are on target", () => {
    const a = answers(2, { fruit: 1, beans: 0, fish: 0 });
    expect(onTarget(a)).toBe(6);
    expect(foodChanges(a).map((c) => c.kind)).toEqual(["beans", "fish", "fruit"]);
    expect(foodChanges(answers(2))).toEqual([]);
  });
});
