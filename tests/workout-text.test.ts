import { describe, expect, it } from "vitest";

import { exerciseLines } from "@/lib/domain/workout-plan";
import { WORKOUT_PROMPT, readWorkouts } from "@/lib/domain/workout-text";

const US = { unit: "lb" as const, distUnit: "mi" as const };
const read = (t: string, u: { unit: "kg" | "lb"; distUnit: "km" | "mi" } = US) => readWorkouts(t, u);

describe("a plan as text", () => {
  it("reads its own instructions' example back", () => {
    const example = WORKOUT_PROMPT.slice(WORKOUT_PROMPT.indexOf("Mon:"), WORKOUT_PROMPT.indexOf("Rules:"));
    const { sessions, unread } = read(example);
    expect(unread).toBe(0);
    expect(sessions.map((s) => [s.name, s.days, s.minutes, s.kind, s.body])).toEqual([
      ["Upper body", [0], 45, "strength", "upper"],
      ["Easy run", [1], 30, "easy", "all"],
      ["Intervals", [3], 40, "hard", "all"],
    ]);
    expect(exerciseLines(sessions[0].workout)).toEqual(["Bench press 3 × 5 @ 135 lb", "Pull-up 3 × 8", "Plank 3 × 40 s"]);
    expect(sessions[0].workout!.exercises.map((e) => e.restSec)).toEqual([120, 90, 90]);
    expect(sessions[2].workout!.exercises[0]).toMatchObject({ type: "run", sets: 6, distanceM: 400, distIn: "m", restSec: 120 });
  });
  it("reads the ways people write it", () => {
    const { sessions } = read(
      "My plan\n\n**Monday & Thursday - Legs**\n1. Back squat: 5 sets of 5 at 225lbs\n- 3 x 8-10 Romanian deadlift\nTuesday: 45 min easy ride\nWednesday: Rest\nSaturday: Long run 10 miles"
    );
    expect(sessions.map((s) => [s.name, s.days])).toEqual([["Legs", [0, 3]], ["Easy ride", [1]], ["Long run", [5]]]);
    expect(exerciseLines(sessions[0].workout)).toEqual(["Back squat 5 × 5 @ 225 lb", "Romanian deadlift 3 × 8"]);
    expect(sessions[1]).toMatchObject({ kind: "easy", minutes: 45, workout: { exercises: [{ type: "bike", timeSec: 2700 }] } });
    expect(sessions[2].workout!.exercises[0].distanceM).toBeCloseTo(16093.44);
  });
  it("keeps what it can't read with the workout it was under", () => {
    const { sessions, unread } = read("Mon: Push\nBench press 3x5\nFeel the burn\nWed: Pull\nSomething by feel");
    expect(unread).toBe(2);
    expect(sessions.map((s) => s.notes)).toEqual(["Feel the burn", "Something by feel"]);
  });
  it("uses the units it's written in, and changes the odd one out", () => {
    const { sessions, unit, distUnit } = read("Mon: Lift\nSquat 3x5 @ 100 kg\nBench press 3x5 @ 80 kg\nRow 3x8 @ 100 lb\nTue: Run 5 km");
    expect([unit, distUnit]).toEqual(["kg", "km"]);
    expect(sessions[0].workout!.exercises.map((e) => e.weight)).toEqual([100, 80, 45.5]);
  });
  it("knows a run's intervals from reps, and sets with no number", () => {
    const { sessions, unread } = read("Mon: Upper\nPull-ups 3 x AMRAP\nFarmer's carry 3 x 40 m\nTue: Run\n5k easy\nIntervals: 8 x 400m with 90s rest\nPlank 3 x 45 s\nWed: 8 mi run\nThu: Cross train 30 min");
    expect(unread).toBe(0);
    expect(exerciseLines(sessions[0].workout)).toEqual(["Pull-ups 3 sets", "Farmer's carry 3 × 40"]);
    expect(exerciseLines(sessions[1].workout)).toEqual(["Easy 5 km", "Intervals 8 × 400 m", "Plank 3 × 45 s"]);
    expect(sessions[1].workout!.exercises[1]).toMatchObject({ type: "run", restSec: 90 });
    // How long it takes comes from how far it is.
    expect(sessions.slice(2).map((s) => [s.name, s.kind, s.minutes])).toEqual([["Run", "easy", 85], ["Cross train", "easy", 30]]);
  });
  it("finds nothing in a text without days", () => {
    expect(read("hello there\n3x5 bench").sessions).toEqual([]);
  });
  it("takes a weight without its unit", () => {
    const { sessions } = readWorkouts("Mon: Upper\nBench press 4x8 @ 135\nSquat 3x5 @8", { unit: "lb", distUnit: "mi" });
    const [bench, squat] = sessions[0].workout!.exercises;
    expect([bench.name, bench.sets, bench.target, bench.weight]).toEqual(["Bench press", 4, 8, 135]);
    expect(squat.weight).toBeNull();
  });
});
