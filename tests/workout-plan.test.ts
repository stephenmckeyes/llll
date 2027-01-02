import { describe, expect, it } from "vitest";

import { generateInstances } from "@/lib/domain/rhythms";
import { mondayOf, parseWorkoutPlan, planDay, planOn, planRhythm, scoreWorkouts, type Session, type WorkoutPlan } from "@/lib/domain/workout-plan";

const s = (kind: Session["kind"], minutes: number, days: number[], more: Partial<Session> = {}): Session => ({
  id: kind + days.join(""), kind, name: "", minutes, body: "all", slot: null, time: null, notes: "", workout: null, days, ...more,
});
const week = (...sessions: Session[]): WorkoutPlan => ({ length: 7, start: "2026-12-28", sessions, grow: null });

describe("the level", () => {
  it("puts cardio without strength near the middle, and the guidelines well above it", () => {
    expect(scoreWorkouts(week(s("easy", 30, [0, 1, 2, 3, 4]))).level).toBeGreaterThanOrEqual(48);
    expect(scoreWorkouts(week(s("easy", 30, [0, 1, 2, 3, 4]))).level).toBeLessThanOrEqual(56);
    expect(scoreWorkouts(week(s("easy", 30, [0, 1, 2, 3, 4]), s("strength", 30, [1, 4]))).level).toBeGreaterThan(75);
  });
  it("reaches 99 with all four, and more doesn't take anything away", () => {
    const full = [s("easy", 60, [0, 2, 4, 6]), s("hard", 30, [1]), s("strength", 45, [1, 3]), s("balance", 15, [0, 4])];
    expect(scoreWorkouts(week(...full)).level).toBe(99);
    expect(scoreWorkouts(week(...full)).fixes).toEqual([]);
    expect(scoreWorkouts(week(...full.map((x) => ({ ...x, minutes: x.minutes * 3 })))).level).toBe(99);
  });
  it("scores a goal that leaves a half out below one that doesn't, both ways", () => {
    const lifter = scoreWorkouts(week(s("strength", 75, [0, 1, 3, 4])));
    const runner = scoreWorkouts(week(s("easy", 90, [0, 1, 2, 3, 5]), s("hard", 60, [4])));
    expect(lifter.level).toBeLessThan(runner.level);
    expect(runner.level).toBeLessThan(85);
    expect(lifter.fixes[0].key).toBe("cardio");
    expect(runner.fixes[0].key).toBe("strength");
  });
  it("counts upper body and legs apart", () => {
    const r = scoreWorkouts(week(s("strength", 45, [0, 2], { body: "upper" })));
    expect(r.parts.find((p) => p.key === "strength")!.score).toBe(0.5);
    expect(r.parts.find((p) => p.key === "strength")!.add).toContain("leg");
  });
  it("evens a longer cycle out to a week, and counts what was really done", () => {
    const cycle: WorkoutPlan = { length: 14, start: "2026-12-28", sessions: [s("easy", 60, [0, 3, 6, 9, 12])], grow: null };
    expect(scoreWorkouts(cycle).parts[0].yours).toBe("150 min a week");
    expect(scoreWorkouts(cycle, 0.5).parts[0].yours).toBe("75 min a week");
    expect(scoreWorkouts(cycle, 0.5).level).toBeLessThan(scoreWorkouts(cycle).level);
  });
});

describe("on the calendar", () => {
  it("is on its weekdays in a week, and keeps its beat in a cycle", () => {
    expect(planRhythm(week(s("easy", 30, [0, 5])))).toEqual({ type: "weekdays", days: ["mon", "sat"] });
    const four: WorkoutPlan = { length: 4, start: "2026-12-30", sessions: [s("strength", 40, [0]), s("hard", 20, [1])], grow: null };
    const dates = generateInstances(planRhythm(four), { from: "2027-01-01", to: "2027-01-08" }, { anchor: four.start }).map((i) => i.scheduledFor);
    expect(dates).toEqual(["2027-01-03", "2027-01-04", "2027-01-07", "2027-01-08"]);
    for (const d of dates) expect(planOn(four, d)).not.toBeNull();
    expect(planOn(four, "2027-01-05")).toBeNull();
  });
  it("knows the day before the start too", () => {
    expect(planDay({ length: 4, start: "2026-12-30" }, "2026-12-29")).toBe(3);
    expect(mondayOf("2026-12-31")).toBe("2026-12-28");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
  });
  it("says what that day is", () => {
    const plan = week(s("strength", 45, [0], { name: "Push", time: "18:00", notes: "Bench 3x5" }), s("easy", 20, [0]));
    expect(planOn(plan, "2027-01-04")).toEqual({
      name: "Push + Easy cardio",
      notes: "Push, 45 min\nBench 3x5\n\nEasy cardio, 20 min",
      planned_on: "2027-01-04",
      planned_time: "18:00",
      planned_end_time: "18:45",
      workout: null,
    });
  });
  it("opens every exercise of that day, and says them in words", () => {
    const squat = { id: "x_1", name: "Squat", sets: 3, target: 5, measure: "reps" as const, weight: 135, restSec: 120 };
    const run = { id: "x_2", name: "Run", sets: 1, target: null, measure: "reps" as const, weight: null, restSec: 0, type: "run" as const, distanceM: 3 * 1609.344 };
    const lb = { unit: "lb" as const, distUnit: "mi" as const };
    const plan = week(
      s("strength", 45, [0], { workout: { ...lb, exercises: [squat] } }),
      s("hard", 30, [0, 2], { workout: { ...lb, exercises: [run] } }),
      s("balance", 10, [4])
    );
    const monday = planOn(plan, "2027-01-04")!;
    expect(monday.workout?.exercises.map((e) => e.name)).toEqual(["Squat", "Run"]);
    expect(monday.notes).toBe("Lifting, 45 min\nSquat 3 × 5 @ 135 lb\n\nHard cardio, 30 min\nRun 3 mi");
    expect(planOn(plan, "2027-01-06")!.workout?.exercises).toHaveLength(1);
    // Nothing written down: one tap, like before.
    expect(planOn(plan, "2027-01-08")!.workout).toBeNull();
    // Plans saved before exercises still open.
    const old = { ...plan, sessions: plan.sessions.map((x) => ({ ...x, workout: undefined })) };
    expect(parseWorkoutPlan(old)?.sessions.every((x) => x.workout === null)).toBe(true);
  });
  it("drops days a shorter cycle no longer has", () => {
    expect(parseWorkoutPlan({ length: 3, start: "2026-12-30", sessions: [s("easy", 30, [1, 6]), s("hard", 30, [5])] })?.sessions.map((x) => x.days)).toEqual([[1]]);
    expect(parseWorkoutPlan({ length: 3, start: "2026-12-30", sessions: [s("easy", 30, [5])] })).toBeNull();
  });
});
