import { describe, expect, it } from "vitest";

import { fitness } from "@/lib/domain/abilities";
import {
  AREAS,
  LIFTS,
  areaStanding,
  bodyWeightOn,
  says,
  formatSet,
  liftFor,
  liftMeaning,
  liftStanding,
  matchLift,
  scoreSet,
  scoreSets,
  searchLifts,
  strength,
  tooHeavy,
  type BodyWeight,
  type LiftSet,
} from "@/lib/domain/strength";

const today = "2026-12-27";
const set = (lift: string, kg: number | null, reps: number, p: Partial<LiftSet> = {}): LiftSet => ({
  id: `${lift}${kg}${reps}`, date: "2026-12-01", lift, reps, kg, source: "manual", label: null, ...p,
});
const me: BodyWeight[] = [{ day: "2026-11-01", kg: 80 }];
const score = (...s: LiftSet[]) => scoreSets(s, me);

describe("strength", () => {
  it("every name means one exercise and every area can be measured", () => {
    const seen = new Map<string, string>();
    for (const l of LIFTS)
      for (const n of new Set([l.name, l.key.replace(/-/g, " "), ...l.also].map((x) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()))) {
        expect(seen.has(n) && seen.get(n) !== l.key, `${n}: ${seen.get(n)} and ${l.key}`).toBe(false);
        seen.set(n, l.key);
      }
    for (const a of AREAS) expect(LIFTS.some((l) => l.main.includes(a.key)), a.name).toBe(true);
    for (const l of LIFTS) expect(l.key).toMatch(/^[a-z0-9-]{2,40}$/);
  });
  it("finds an exercise by any of its names", () => {
    expect(matchLift("OHP")?.key).toBe("overhead-press");
    expect(matchLift(" Military Press ")?.key).toBe("overhead-press");
    expect(matchLift("Push-Ups")?.key).toBe("push-up");
    expect(matchLift("My special move")).toBeNull();
    expect(searchLifts("bench")[0].key).toBe("bench-press");
    expect(searchLifts("db row")[0].key).toBe("dumbbell-row");
    expect(searchLifts("", "back")[0].main).toContain("back");
    expect(searchLifts("zzz")).toEqual([]);
  });
  it("the main lifts hit their table, and more reps are worth more", () => {
    expect(scoreSet(set("squat", 66, 1), [])!.level).toBeCloseTo(25);
    expect(scoreSet(set("bench-press", 115, 1), [])!.level).toBeCloseTo(50);
    expect(scoreSet(set("deadlift", 355, 1), [])!.level).toBeCloseTo(99);
    expect(scoreSet(set("squat", 100, 8), [])!.level).toBeGreaterThan(scoreSet(set("squat", 100, 3), [])!.level);
  });
  it("dumbbells count both hands", () => {
    const one = scoreSet(set("dumbbell-bench", 40, 1), [])!.level;
    expect(one).toBeCloseTo(scoreSet(set("bench-press", 100, 1), [])!.level);
  });
  it("body weight moves use the weight you had then, or a light one as a floor", () => {
    expect(bodyWeightOn([...me, { day: "2026-12-15", kg: 90 }], "2026-12-10")).toBe(80);
    expect(bodyWeightOn(me, "2026-01-01")).toBe(80);
    expect(scoreSet(set("pull-up", null, 8), me)).toMatchObject({ floor: false });
    const guess = scoreSet(set("pull-up", null, 8), [])!;
    expect(guess.floor).toBe(true);
    expect(guess.level).toBeLessThan(scoreSet(set("pull-up", null, 8), me)!.level);
    expect(scoreSet(set("pull-up", 10, 8), me)!.level).toBeGreaterThan(scoreSet(set("pull-up", null, 8), me)!.level);
  });
  it("over 10 reps is a floor for strength and counts for muscular endurance", () => {
    const s = scoreSet(set("push-up", null, 30), me)!;
    expect(s.floor).toBe(true);
    expect(s.level).toBeCloseTo(scoreSet(set("push-up", null, 10), me)!.level);
    expect(s.endurance!).toBeGreaterThan(s.level);
    expect(scoreSet(set("push-up", null, 10), me)!.endurance).toBeNull();
    expect(liftStanding([s], "push-up", today, "muscular")?.state).toBe("measured");
  });
  it("one set says something about strength, power and endurance", () => {
    const heavy = scoreSet(set("bench-press", 100, 5), me)!;
    expect(says(heavy, "strength")).toMatchObject({ floor: false });
    for (const q of ["power", "muscular"] as const) {
      const s = says(heavy, q)!;
      expect(s.floor).toBe(true);
      expect(s.level).toBeLessThan(heavy.level);
    }
    // A fast lift shows power itself, a light set of many reps doesn't at all.
    expect(says(scoreSet(set("power-clean", 80, 3), me)!, "power")).toMatchObject({ floor: false });
    expect(says(scoreSet(set("power-clean", 60, 8), me)!, "power")).toMatchObject({ floor: true });
    expect(says(scoreSet(set("push-up", null, 30), me)!, "power")).toBeNull();
  });
  it("muscular endurance is set by the weakest of push, pull and legs too", () => {
    const push = set("push-up", null, 30), pull = set("barbell-row", 40, 20), legs = set("squat", 60, 20);
    expect(strength(score(push), today, "muscular").standing).toBeNull();
    const all = strength(score(push, pull, legs), today, "muscular");
    expect(all.standing).toMatchObject({ state: "measured" });
    // A strength level always comes with at least some endurance.
    expect(strength(score(set("bench-press", 100, 5), set("barbell-row", 60, 5), set("squat", 120, 5)), today, "muscular").standing?.state).toBe("at_least");
  });
  it("a partly worked area gets a floor below the lift's own level", () => {
    const b = score(set("bench-press", 100, 5));
    expect(areaStanding(b, "chest", today)?.state).toBe("measured");
    const shoulders = areaStanding(b, "shoulders", today)!;
    expect(shoulders.state).toBe("at_least");
    expect(shoulders.level).toBeLessThan(areaStanding(b, "chest", today)!.level);
    expect(areaStanding(b, "back", today)).toBeNull();
  });
  it("needs a push, a pull and a leg lift, then shows the weakest", () => {
    const push = set("bench-press", 100, 5), pull = set("barbell-row", 60, 5), legs = set("squat", 120, 5);
    expect(strength([], today).missing).toHaveLength(3);
    expect(strength(score(push, legs), today)).toMatchObject({ standing: null, missing: [expect.stringContaining("pull")] });
    const all = strength(score(push, pull, legs), today);
    expect(all.missing).toEqual([]);
    expect(all.standing!.best.lift.key).toBe("barbell-row");
    // Logging something new that is weaker in another area doesn't pull it down.
    expect(strength(score(push, pull, legs, set("lateral-raise", 4, 5), set("dumbbell-curl", 5, 5)), today).standing!.exact)
      .toBeCloseTo(all.standing!.exact);
  });
  it("lifts over a year old don't make a current level", () => {
    const old = score(set("squat", 120, 5, { date: "2025-01-01" }));
    expect(liftStanding(old, "squat", today)?.state).toBe("old");
    expect(strength(old, today).missing).toHaveLength(3);
  });
  it("doing what the next level says really reaches it", () => {
    for (const l of LIFTS)
      for (const level of [10, 30, 45, 60, 80])
        for (const u of ["kg", "lb"] as const) {
          const m = liftMeaning(l, level, u, 80);
          const reps = Number(/× (\d+)|^(\d+) rep/.exec(m)?.slice(1).find(Boolean));
          const w = /^([\d.]+) (kg|lb)/.exec(m);
          const kg = w ? Number(w[1]) * (w[2] === "lb" ? 0.45359237 : 1) : null;
          expect(scoreSet(set(l.key, kg, reps), me)!.level, `${l.key} ${level} ${m}`).toBeGreaterThanOrEqual(level - 1e-6);
        }
  });
  it("words and typos", () => {
    expect(formatSet({ reps: 8, kg: 9.0718474 }, liftFor("pull-up")!, "lb")).toBe("8 reps + 20 lb");
    expect(formatSet({ reps: 5, kg: 30 }, liftFor("dumbbell-shoulder-press")!, "kg")).toBe("30 kg each × 5");
    expect(tooHeavy(liftFor("bench-press")!, 250, 1, null)).toBe(false);
    expect(tooHeavy(liftFor("bench-press")!, 500, 1, null)).toBe(true);
  });
  it("fitness compares strength with the other abilities", () => {
    const run = { id: "r", kind: "run" as const, date: "2026-12-01", distanceM: 5000, timeSec: 1258, climbM: null, packKg: null, grade: null, source: "manual" as const, estimated: false, label: null, adventureId: null };
    const lifts = { sets: [set("bench-press", 50, 5), set("barbell-row", 50, 5), set("squat", 70, 5)], weights: me };
    const f = fitness([run], lifts, today);
    expect(f.weakest).toBe("strength");
    expect(f.all.find((x) => x.a.key === "aerobic")?.s?.level).toBe(50);
    expect(fitness([], { sets: [], weights: [] }, today).weakest).toBeNull();
  });
});
