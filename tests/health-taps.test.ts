import { describe, expect, it } from "vitest";

import { addDaysTo, withPairs } from "@/lib/domain/health";
import { foodFromTaps, saidFirst, sleepFromTaps, type Tap } from "@/lib/domain/health-taps";
import { followedIn, mealTimes, nutritionActivities, type NutritionPlan } from "@/lib/domain/nutrition";
import { parseEntrySchema } from "@/lib/domain/entries";
import { sleepActivities, sleepStatus } from "@/lib/domain/sleep";

const TODAY = "2027-01-15"; // a Friday
const tap = (kind: string, day: string, status: string, done = status === "completed" ? 1 : 0, of = 1, entry?: unknown): Tap => ({ kind, day, status, done, of, entry });
const meal = (name: string, time: string | null, days = [0, 1, 2, 3, 4, 5, 6]) => ({ id: name.toLowerCase(), name, time, days, foods: [{ food: "x", qty: 1, unit: "g" }] });
const plan = (...meals: ReturnType<typeof meal>[]): NutritionPlan => ({ meals, custom: [], body: null });
const three = plan(meal("Breakfast", "07:00"), meal("Lunch", null), meal("Dinner", "18:00"));

describe("meals from the calendar", () => {
  it("counts each meal, so one missed meal isn't a missed day", () => {
    const d = foodFromTaps([tap("eat_meals", "2027-01-11", "completed", 3, 3), tap("eat_meals", "2027-01-12", "missed", 2, 3), tap("eat_meals", "2027-01-13", "pending", 1, 3), tap("eat_meals", "2027-01-14", "pending", 0, 3)], three, TODAY);
    expect(d.map((x) => Math.round(x.score * 100))).toEqual([100, 67, 33]);
    expect(d[1].meals).toEqual({ done: 2, of: 3 });
  });
  it("shows today as it goes, and only counts it once it's over or full", () => {
    const at = (done: number, status = "pending") => foodFromTaps([tap("eat_meals", TODAY, status, done, 3)], three, TODAY);
    expect(at(1)[0]).toMatchObject({ open: true, meals: { done: 1, of: 3 } });
    expect(followedIn(at(1), "2027-01-01", null)).toEqual({ followed: 0, marked: 0 });
    expect(followedIn(at(3, "completed"), "2027-01-01", null)).toEqual({ followed: 1, marked: 1 });
  });
  it("asks for no more meals than the plan has that day", () => {
    const p = plan(meal("Breakfast", "07:00", [0, 1, 2, 3, 4]), meal("Lunch", "12:00"), meal("Dinner", "18:00"));
    expect(mealTimes(p)).toEqual(["07:00", "12:00", "18:00"]);
    expect(foodFromTaps([tap("eat_meals", "2027-01-10", "pending", 2, 3)], p, TODAY)[0].score).toBe(1); // a Sunday
  });
  it("still takes the whole day in one tap, and the page has the last word", () => {
    const d = foodFromTaps([tap("follow_plan", "2027-01-11", "completed"), tap("follow_plan", "2027-01-12", "missed"), tap("follow_plan", "2027-01-13", "pending")], three, TODAY);
    expect(d.map((x) => x.score)).toEqual([1, 0]);
    expect(saidFirst([{ day: "2027-01-12", score: 0.5, swap: null }], d).find((x) => x.day === "2027-01-12")!.score).toBe(0.5);
  });
  it("gives every meal its own time, and offers meals only when there's more than one", () => {
    expect(mealTimes(three)).toEqual(["07:00", "12:30", "18:00"]);
    expect(mealTimes(plan(meal("A", "12:00"), meal("B", "12:00")))).toEqual(["12:00", "12:15"]);
    expect(nutritionActivities(three).map((a) => a.kind)).toEqual(["eat_meals", "follow_plan", "meal_prep", "check_plan"]);
    expect(nutritionActivities(plan(meal("Lunch", null))).map((a) => a.kind)).not.toContain("eat_meals");
  });
});

describe("nights from the calendar", () => {
  const target = { bed: "22:30", wake: "06:30" };
  const status = (taps: Tap[]) => sleepStatus(sleepFromTaps(taps, target.bed), target, TODAY);
  it("takes one tap for the whole night", () => {
    expect(status([tap("night", "2027-01-14", "completed"), tap("night", "2027-01-15", "missed")])).toMatchObject({ nights: 2, onTarget: 1 });
  });
  it("puts an evening with the morning after it, and half a night is half", () => {
    const s = status([tap("phone", "2027-01-13", "completed"), tap("same_wake", "2027-01-14", "completed"), tap("phone", "2027-01-14", "completed"), tap("same_wake", "2027-01-15", "missed")])!;
    expect(s).toMatchObject({ nights: 2, onTarget: 1 });
    expect(s.days.at(-1)).toEqual({ day: TODAY, met: false, half: true });
    expect(s.facts.map((f) => f.text)).toEqual(["In bed on time 2 of 2 nights", "Up on time 1 of 2 mornings"]);
  });
  it("waits for the morning before it says anything about a night", () => {
    const s = status([tap("phone", addDaysTo(TODAY, -1), "completed")])!;
    expect(s).toMatchObject({ nights: 0, onTarget: 0 });
    expect(s.days.at(-1)!.met).toBeNull();
  });
  it("keeps a bedtime after midnight on its own day", () => {
    expect(sleepFromTaps([tap("phone", TODAY, "completed")], "00:15")[0].day).toBe(TODAY);
  });
  it("reads the times when they're filled in, over a tap", () => {
    const form = sleepActivities(target).find((a) => a.form)!.form!;
    expect(parseEntrySchema("form", form).ok).toBe(true);
    const entry = { kind: "form", schema: form, answers: { bed: "23:10", up: "06:40", fall: "10–20" } };
    const [log] = sleepFromTaps([tap("night", TODAY, "completed"), tap("log_sleep", TODAY, "completed", 1, 1, entry)], target.bed);
    expect(log).toEqual({ day: TODAY, bed: "23:10", awake: "06:40", fall_asleep_min: 15, asleep: "23:25", calendar: true });
    const [quick] = sleepFromTaps([tap("log_sleep", TODAY, "completed", 1, 1, { ...entry, answers: { bed: "22:30", up: "06:30" } })], target.bed);
    expect(quick).toMatchObject({ fall_asleep_min: null, asleep: "22:45" });
    expect(sleepStatus([log], target, TODAY)).toMatchObject({ nights: 1, onTarget: 0 }); // 40 minutes late
  });
  it("has three ways to keep track, and two that only remind", () => {
    const items = sleepActivities(target);
    expect(items.filter((a) => a.fills).map((a) => withPairs([a]).length)).toEqual([1, 2, 1]);
    expect(items.filter((a) => !a.fills)).toHaveLength(2);
  });
});
