import { describe, expect, it } from "vitest";

import { draftOf, toWorkoutPlan } from "@/app/_components/exercise-editor";
import { formatTarget, restAfter, workoutPlanSchema, type WorkoutPlan } from "@/lib/domain/entries";
import { exerciseLines } from "@/lib/domain/workout-plan";

const plan: WorkoutPlan = {
  unit: "lb",
  distUnit: "mi",
  exercises: [
    { id: "a", name: "Bench press", sets: 3, target: 8, measure: "reps", weight: 135, restSec: 0, withNext: true },
    { id: "b", name: "Barbell row", sets: 3, target: 8, measure: "reps", weight: 115, restSec: 120 },
    { id: "c", name: "Plank", sets: 2, target: 60, measure: "seconds", weight: null, restSec: 45 },
    { id: "d", name: "Sprints", sets: 6, target: null, measure: "reps", weight: null, restSec: 90, type: "run", distanceM: 200, distIn: "m", climbM: null, packKg: null },
    { id: "e", name: "Easy run", sets: 1, target: null, measure: "reps", weight: null, restSec: 0, type: "run", distanceM: null, timeSec: 1800, climbM: null, packKg: null },
  ],
};

describe("the exercise editor", () => {
  it("gives back what it was given", () => {
    const again = toWorkoutPlan(draftOf(plan));
    expect(again).toEqual(plan);
    expect(workoutPlanSchema.safeParse(again).success).toBe(true);
  });

  it("keeps a sprint in meters when everything else is in miles", () => {
    const d = draftOf(plan);
    expect(d.exercises[3]).toMatchObject({ amount: "200", in: "m" });
    expect(formatTarget(plan.exercises[3], "lb", "mi")).toBe("6 × 200 m");
    d.exercises[3].in = "mi";
    d.exercises[3].amount = "0.5";
    expect(toWorkoutPlan(d).exercises[3]).toMatchObject({ distanceM: 804.7, distIn: "mi" });
  });

  it("plans by time", () => {
    expect(draftOf(plan).exercises[2]).toMatchObject({ amount: "1", in: "min" });
    expect(formatTarget(plan.exercises[2], "lb", "mi")).toBe("2 × 1 min");
    expect(formatTarget(plan.exercises[4], "lb", "mi")).toBe("30 min");
  });

  it("rests after both halves of a superset", () => {
    expect(restAfter(plan.exercises, 0)).toBe(0);
    expect(restAfter(plan.exercises, 1)).toBe(120);
    expect(exerciseLines(plan)[1]).toBe("+ Barbell row 3 × 8 @ 115 lb");
    // The last one has nothing to go on to.
    const d = draftOf({ ...plan, exercises: plan.exercises.slice(0, 1) });
    expect(toWorkoutPlan(d).exercises[0].withNext).toBeUndefined();
  });
});
