// Tests for lib/domain/entries.ts — Form / Workout activities (migration
// 0092) and value-goal metrics (0093). These parsers guard every write
// (builder → activities.entry_schema, completion → completions.entry), so
// the rules below are the contract the server relies on.

import { describe, expect, it } from "vitest";

import {
  asCompletionEntry,
  entryMetrics,
  formatAnswer,
  formatTarget,
  metricValue,
  parseEntrySchema,
  parseFormAnswers,
  parseWorkoutLog,
  planWithExtras,
  scaleBounds,
  summarizeWorkout,
  type FormSchema,
  type WorkoutEntry,
  type WorkoutPlan,
} from "@/lib/domain/entries";

const form: FormSchema = {
  fields: [
    { id: "f_dist", type: "number", label: "Distance", required: false, unit: "km", min: 0, max: 100 },
    { id: "f_feel", type: "scale", label: "Feel", required: true, min: 1, max: 5 },
    { id: "f_mood", type: "single_select", label: "Mood", required: false, options: ["Good", "Meh"] },
    { id: "f_tags", type: "multi_select", label: "Tags", required: false, options: ["Hills", "Rain"] },
    { id: "f_solo", type: "yes_no", label: "Solo?", required: false },
    { id: "f_note", type: "long_text", label: "Notes", required: false },
  ],
};

const plan: WorkoutPlan = {
  unit: "kg",
  exercises: [
    { id: "x_squat", name: "Squat", sets: 3, target: 10, measure: "reps", weight: 60, restSec: 90 },
    { id: "x_plank", name: "Plank", sets: 2, target: 45, measure: "seconds", weight: null, restSec: 30 },
  ],
};

describe("parseEntrySchema", () => {
  it("accepts a valid form and keeps only the props each type uses", () => {
    const r = parseEntrySchema("form", {
      fields: [
        { id: "f_a", type: "short_text", label: " Name ", required: true, unit: "kg", options: ["x"] },
        { id: "f_b", type: "scale", label: "Feel", required: false },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fields = (r.value as FormSchema).fields;
    expect(fields[0]).toEqual({ id: "f_a", type: "short_text", label: "Name", required: true });
    // Scale bounds default to 1–5.
    expect(fields[1]).toMatchObject({ min: 1, max: 5 });
  });

  it("rejects an empty form, a blank label, and a select with no options", () => {
    expect(parseEntrySchema("form", { fields: [] }).ok).toBe(false);
    expect(
      parseEntrySchema("form", { fields: [{ id: "f_a", type: "number", label: "  ", required: false }] }).ok
    ).toBe(false);
    const noOpts = parseEntrySchema("form", {
      fields: [{ id: "f_a", type: "single_select", label: "Pick", required: false, options: [] }],
    });
    expect(noOpts).toEqual({ ok: false, error: "“Pick” needs at least one option." });
  });

  it("rejects duplicate ids and unsafe ids", () => {
    const dup = parseEntrySchema("form", {
      fields: [
        { id: "f_a", type: "number", label: "A", required: false },
        { id: "f_a", type: "number", label: "B", required: false },
      ],
    });
    expect(dup.ok).toBe(false);
    expect(
      parseEntrySchema("form", { fields: [{ id: "a b<", type: "number", label: "A", required: false }] }).ok
    ).toBe(false);
  });

  it("validates workout plans", () => {
    expect(parseEntrySchema("workout", plan).ok).toBe(true);
    expect(parseEntrySchema("workout", { ...plan, exercises: [] }).ok).toBe(false);
    expect(
      parseEntrySchema("workout", {
        ...plan,
        exercises: [{ ...plan.exercises[0], sets: 0 }],
      }).ok
    ).toBe(false);
  });
});

describe("parseFormAnswers", () => {
  it("coerces values per type and drops unknown keys", () => {
    const r = parseFormAnswers(form, {
      f_dist: "5.2",
      f_feel: 4,
      f_mood: "Good",
      f_tags: ["Rain", "Nope"],
      f_solo: "yes",
      f_note: "  windy  ",
      junk: "x",
    });
    expect(r).toEqual({
      ok: true,
      value: { f_dist: 5.2, f_feel: 4, f_mood: "Good", f_tags: ["Rain"], f_solo: true, f_note: "windy" },
    });
  });

  it("enforces required fields and numeric ranges", () => {
    expect(parseFormAnswers(form, {})).toEqual({ ok: false, error: "“Feel” is required." });
    expect(parseFormAnswers(form, { f_feel: 9 })).toEqual({
      ok: false,
      error: "“Feel” must be at most 5.",
    });
    expect(parseFormAnswers(form, { f_feel: 3, f_dist: -1 })).toEqual({
      ok: false,
      error: "“Distance” must be at least 0.",
    });
  });

  it("treats options not on the form as unanswered", () => {
    const r = parseFormAnswers(form, { f_feel: 2, f_mood: "Great" });
    expect(r.ok && r.value.f_mood).toBe(null);
  });
});

describe("workouts", () => {
  const entry: WorkoutEntry = {
    kind: "workout",
    plan,
    startedAt: null,
    finishedAt: null,
    sets: [
      { exerciseId: "x_squat", set: 1, value: 10, weight: 60, done: true },
      { exerciseId: "x_squat", set: 2, value: 8, weight: 65, done: true },
      { exerciseId: "x_squat", set: 3, value: 10, weight: 70, done: false },
      { exerciseId: "x_plank", set: 1, value: 45, weight: null, done: true },
    ],
  };

  it("parseWorkoutLog keeps only sets for exercises in the plan", () => {
    const r = parseWorkoutLog(plan, {
      sets: [...entry.sets, { exerciseId: "x_gone", set: 1, value: 5, weight: null, done: true }],
      startedAt: "2026-11-29T10:00:00Z",
      finishedAt: "not a date",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.sets).toHaveLength(4);
    expect(r.value.startedAt).toBe("2026-11-29T10:00:00.000Z");
    expect(r.value.finishedAt).toBe(null);
  });

  it("summarizeWorkout counts only done sets", () => {
    const [squat, plank] = summarizeWorkout(entry);
    expect(squat).toMatchObject({ setsDone: 2, topWeight: 65, volume: 10 * 60 + 8 * 65, totalValue: 18 });
    expect(plank).toMatchObject({ setsDone: 1, topWeight: null, volume: 0, totalValue: 45 });
  });

  it("formatTarget describes the plan", () => {
    expect(formatTarget(plan.exercises[0], "kg")).toBe("3 × 10 @ 60 kg");
    expect(formatTarget(plan.exercises[1], "kg")).toBe("2 × 45s");
  });

  it("goal metrics sum a form number or an exercise's done reps/seconds", () => {
    expect(entryMetrics("form", form)).toEqual([{ key: "f:f_dist", label: "Distance", unit: "km" }]);
    expect(entryMetrics("workout", plan).map((m) => [m.key, m.unit])).toEqual([
      ["x:x_squat", "reps"],
      ["x:x_plank", "s"],
    ]);
    expect(metricValue(entry, "x:x_squat")).toBe(18);
    expect(metricValue(entry, "x:x_plank")).toBe(45);
    expect(metricValue(entry, "f:f_dist")).toBe(null);
    const formEntry = { kind: "form" as const, schema: form, answers: { f_dist: 5.2 } };
    expect(metricValue(formEntry, "f:f_dist")).toBe(5.2);
  });
});

describe("display + narrowing", () => {
  it("formatAnswer renders each type", () => {
    const [dist, feel] = form.fields;
    expect(formatAnswer(dist, 5.2)).toBe("5.2 km");
    expect(formatAnswer(feel, 4)).toBe("4 / 5");
    expect(formatAnswer(form.fields[4], true)).toBe("Yes");
    expect(formatAnswer(form.fields[3], ["Hills", "Rain"])).toBe("Hills, Rain");
    expect(formatAnswer(dist, null)).toBe("—");
  });

  it("scaleBounds falls back to 1–5 for nonsense ranges", () => {
    expect(scaleBounds({ id: "s", type: "scale", label: "S", required: false, min: 5, max: 2 })).toEqual({
      min: 1,
      max: 5,
    });
  });

  it("asCompletionEntry rejects malformed stored entries", () => {
    expect(asCompletionEntry(null)).toBe(null);
    expect(asCompletionEntry({ kind: "form", schema: { fields: [] } })).toBe(null);
    expect(asCompletionEntry({ kind: "nope" })).toBe(null);
    expect(asCompletionEntry({ kind: "workout", plan, sets: "bad" })).toMatchObject({ kind: "workout", sets: [] });
  });
});

describe("duration fields", () => {
  const schema: FormSchema = {
    fields: [{ id: "f_med", type: "duration", label: "Meditated", required: true }],
  };
  it("stores whole minutes, validates range, formats as h/m", async () => {
    const { formatMinutes } = await import("@/lib/domain/entries");
    expect(parseFormAnswers(schema, { f_med: 75.4 })).toEqual({ ok: true, value: { f_med: 75 } });
    expect(parseFormAnswers(schema, { f_med: -5 }).ok).toBe(false);
    expect(parseFormAnswers(schema, {})).toEqual({ ok: false, error: "“Meditated” is required." });
    expect(formatMinutes(75)).toBe("1h 15m");
    expect(formatMinutes(45)).toBe("45m");
    expect(formatMinutes(120)).toBe("2h");
    expect(formatAnswer(schema.fields[0], 75)).toBe("1h 15m");
    expect(entryMetrics("form", schema)).toEqual([{ key: "f:f_med", label: "Meditated", unit: "min" }]);
  });
});

describe("exercises added mid-session", () => {
  const extra = { id: "x_new", name: "Curls", sets: 2, target: null, measure: "reps", weight: null, restSec: 60 };
  it("extends the snapshot, so the added sets are kept", () => {
    const r = planWithExtras(plan, [extra]);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.exercises).toHaveLength(plan.exercises.length + 1);
    const log = parseWorkoutLog(r.value, {
      sets: [{ exerciseId: "x_new", set: 1, value: 12, weight: null, done: true }],
    });
    expect(log.ok && log.value.sets).toHaveLength(1);
  });
  it("can't replace a planned exercise, and rejects bad ones", () => {
    const r = planWithExtras(plan, [{ ...extra, id: plan.exercises[0].id }]);
    expect(r.ok && r.value.exercises).toEqual(plan.exercises);
    expect(planWithExtras(plan, [{ ...extra, name: " " }]).ok).toBe(false);
  });
});

describe("runs and hikes in a workout", () => {
  const raw = {
    unit: "lb",
    distUnit: "mi",
    exercises: [
      { id: "x_ruck", name: "Ruck", sets: 1, target: null, measure: "reps", weight: null, restSec: 0, type: "hike", distanceM: 9656.1, climbM: 243.84, packKg: 15.88 },
      { id: "x_squat", name: "Squat", sets: 3, target: 5, measure: "reps", weight: 100, restSec: 90 },
    ],
  };
  const parsed = parseEntrySchema("workout", raw);
  const hikePlan = (parsed.ok ? parsed.value : null) as WorkoutPlan;
  const log = parseWorkoutLog(hikePlan, {
    sets: [
      { exerciseId: "x_ruck", set: 1, value: null, weight: null, done: true, distanceM: 9656.1, timeSec: 7200, climbM: null, packKg: 15.88 },
      { exerciseId: "x_ruck", set: 2, value: null, weight: null, done: false, distanceM: 5000 },
      { exerciseId: "x_squat", set: 1, value: 5, weight: 100, done: true },
    ],
  });
  const entry = { kind: "workout", plan: hikePlan, ...(log.ok ? log.value : {}) } as WorkoutEntry;

  it("keeps the type and numbers through validation and a DB round trip", () => {
    expect(hikePlan.exercises[0]).toMatchObject({ type: "hike", distanceM: 9656.1 });
    const back = asCompletionEntry(JSON.parse(JSON.stringify(entry))) as WorkoutEntry;
    expect(back.sets[0]).toMatchObject({ distanceM: 9656.1, timeSec: 7200, packKg: 15.88 });
    expect(formatTarget(hikePlan.exercises[0], "lb", "mi")).toBe("6 mi · 800 ft up · 35 lb pack");
  });
  it("adds up only finished distance, in the goal's unit", () => {
    expect(entryMetrics("workout", raw)).toEqual([
      { key: "x:x_ruck", label: "Ruck", unit: "mi" },
      { key: "x:x_squat", label: "Squat", unit: "reps" },
    ]);
    expect(metricValue(entry, "x:x_ruck")).toBeCloseTo(6, 3);
    expect(metricValue(entry, "x:x_ruck", "km")).toBeCloseTo(9.656, 3);
    expect(metricValue(entry, "x:x_squat", "reps")).toBe(5);
    expect(summarizeWorkout(entry).map((r) => r.distance)).toEqual([6, null]);
  });
  it("refuses unknown types and impossible numbers", () => {
    const bad = (p: object) =>
      parseEntrySchema("workout", { ...raw, exercises: [{ ...raw.exercises[0], ...p }] }).ok;
    expect(bad({ type: "swim" })).toBe(false);
    expect(bad({ distanceM: -1 })).toBe(false);
  });
});
