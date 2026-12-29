// Skills with five steps (lib/domain/steps.ts) and how places compare with them.
import { describe, expect, it } from "vitest";

import { canFavorite } from "@/lib/domain/coach-specialties";
import { fitnessFrom, isSkillKey, outlook, outlookChip } from "@/lib/domain/levels";
import { STEP_COUNT, STEP_SKILLS, atMyStep, cleanSteps, stepMatch, stepRange, stepSkillFor } from "@/lib/domain/steps";

describe("steps", () => {
  it("has five steps for every skill, and no key a level already uses", () => {
    for (const s of STEP_SKILLS) {
      expect(s.steps).toHaveLength(STEP_COUNT);
      expect(isSkillKey(s.key)).toBe(false);
      expect(canFavorite(s.key)).toBe(true);
    }
  });
  it("reads like a sign", () => {
    expect(stepRange(stepSkillFor("downhill")!, 3)).toBe("Blue runs");
    expect(stepRange(stepSkillFor("downhill")!, 2, 5)).toBe("Green to double black runs");
    expect(stepRange(stepSkillFor("whitewater")!, 3, 4)).toBe("Class III to IV");
    expect(stepRange(stepSkillFor("surfing")!, 1)).toBe("Learner waves");
  });
  it("keeps only real steps", () => {
    const rows = [
      { skill: "surfing", step: 3 },
      { skill: "downhill", step: 6 },
      { skill: "mtb", step: 1.5 },
      { skill: "chess", step: 2 },
    ];
    expect(cleanSteps(rows)).toEqual({ surfing: 3 });
  });
});

describe("a place next to your step", () => {
  const surf = (skillMin: number, skillMax: number) => ({ category: "surf", skillMin, skillMax });
  it("goes by a river's or a trail's hardest part, which can't be skipped", () => {
    const v = (category: string, key: "whitewater" | "mtb", mine: number) =>
      stepMatch({ category, skillMin: 2, skillMax: 4 }, { [key]: mine })!.verdict;
    expect([2, 3, 4, 5].map((n) => v("paddle", "whitewater", n))).toEqual(["not_yet", "stretch", "ready", "ready"]);
    expect([2, 3, 4].map((n) => v("bike", "mtb", n))).toEqual(["not_yet", "stretch", "ready"]);
  });
  it("goes by a ski area's or a beach's easiest part", () => {
    const v = (min: number, mine: number) => stepMatch(surf(min, 5), { surfing: mine })!.verdict;
    expect([v(2, 2), v(1, 4), v(3, 2), v(4, 2)]).toEqual(["ready", "ready", "stretch", "not_yet"]);
    expect(stepMatch(surf(1, 2), {})!.verdict).toBeNull();
    expect(stepMatch({ category: "surf", skillMin: null, skillMax: null }, { surfing: 3 })).toBeNull();
    expect(stepMatch({ category: "hike", skillMin: 1, skillMax: 1 }, { surfing: 3 })).toBeNull();
  });
  it("has something for you only when it isn't all easier or all harder", () => {
    const at = (min: number, max: number) => atMyStep(stepMatch(surf(min, max), { surfing: 3 })!);
    expect([at(1, 3), at(3, 5), at(1, 2), at(4, 5)]).toEqual([true, true, false, false]);
  });
  it("uses the better of skis and a snowboard", () => {
    const m = stepMatch({ category: "downhill", skillMin: 3, skillMax: 5 }, { downhill: 1, snowboarding: 4 })!;
    expect([m.skill.key, m.mine, m.verdict]).toEqual(["snowboarding", 4, "ready"]);
  });

  const today = "2026-12-29";
  const place = { distanceKm: null, elevationGainM: null, estDurationMinutes: null };
  it("shows on a card and in the comparison", () => {
    const o = outlook({ ...place, ...surf(1, 3) }, fitnessFrom([], today, { surfing: 2 }))!;
    expect([o.kind, o.verdict, outlookChip(o)]).toEqual(["steps", "ready", "Learner to head-high waves"]);
  });
  it("needs both the legs and the riding on a rated bike trail", () => {
    const ride = {
      id: "r", kind: "bike" as const, date: "2026-12-01", distanceM: 60000, climbM: 500, timeSec: 10800, packKg: null, grade: null,
      source: "manual" as const, estimated: false, label: null, adventureId: null,
    };
    const trail = { ...place, category: "bike", distanceKm: 20, skillMin: 4, skillMax: 4 };
    const v = (mtb?: number) => outlook(trail, fitnessFrom([ride], today, mtb ? { mtb } : {}))!.verdict;
    expect([v(4), v(3), v(1), v()]).toEqual(["ready", "stretch", "not_yet", null]);
    expect(outlookChip(outlook(trail, fitnessFrom([ride], today))!)).toMatch(/^Cycling \d+, black trails$/);
    // Without a rating it's the ride alone, as before.
    expect(outlook({ ...trail, skillMin: null, skillMax: null }, fitnessFrom([ride], today))!.verdict).toBe("ready");
  });
});
