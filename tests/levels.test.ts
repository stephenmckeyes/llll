import { describe, expect, it } from "vitest";

import { adventureLevels, levelFromXp, xpForLevel } from "@/lib/domain/levels";

describe("levels", () => {
  it("starts at 1 and steps exactly on each boundary", () => {
    expect(levelFromXp(0)).toEqual({ level: 1, xp: 0, into: 0, span: 100, toNext: 100 });
    for (let l = 2; l <= 150; l++) {
      expect(levelFromXp(xpForLevel(l)).level).toBe(l);
      expect(levelFromXp(xpForLevel(l) - 1).level).toBe(l - 1);
    }
  });
  it("matches the documented pace (10 XP per completion)", () => {
    expect(levelFromXp(10 * 10).level).toBe(2);
    expect(levelFromXp(100 * 10).level).toBe(5);
    expect(levelFromXp(450 * 10).level).toBe(10);
  });
  it("only counts adventures that are done, harder ones for more", () => {
    const out = adventureLevels([
      { category: "hike", skillLevel: "beginner", doneOn: "2026-01-01" },
      { category: "hike", skillLevel: "beginner", doneOn: null },
      { category: "climb", skillLevel: "expert", doneOn: "2026-01-01" },
    ]);
    expect(out.map((x) => [x.category, x.done, x.info.xp])).toEqual([
      ["climb", 1, 400],
      ["hike", 1, 50],
    ]);
  });
});
