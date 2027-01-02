import { describe, expect, it } from "vitest";

import { gainsIn, newPlaces } from "@/lib/domain/level-gains";
import type { LevelResult } from "@/lib/domain/levels";

const run = (date: string, distanceM: number, timeSec: number, x: Partial<LevelResult> = {}): LevelResult => ({
  id: date, kind: "run", date, distanceM, timeSec, climbM: null, packKg: null, source: "workout", grade: null, estimated: false, label: null, adventureId: null, ...x,
});
const none = { sets: [], weights: [] };

describe("what went up", () => {
  const before = run("2026-11-20", 5000, 1800);
  it("says what a level was and is, and nothing that stayed or fell", () => {
    const up = gainsIn([before, run("2026-12-15", 5000, 1500)], none, "2026-12-14", "2026-12-20");
    expect(up.length).toBeGreaterThan(0);
    for (const g of up) expect(g.from === null || g.to > g.from).toBe(true);
    expect(gainsIn([before, run("2026-12-15", 5000, 2400)], none, "2026-12-14", "2026-12-20").filter((g) => g.from !== null)).toEqual([]);
    expect(gainsIn([before], none, "2026-12-14", "2026-12-20")).toEqual([]);
  });
  it("doesn't count what came after", () => {
    expect(gainsIn([before, run("2026-12-25", 5000, 1400)], none, "2026-12-14", "2026-12-20")).toEqual([]);
  });
  it("calls the first one the first", () => {
    expect(gainsIn([run("2026-12-15", 5000, 1500)], none, "2026-12-14", "2026-12-20").every((g) => g.from === null)).toBe(true);
  });
  it("only counts somewhere they'd never been as new", () => {
    const at = (date: string, adventureId: string) => run(date, 5000, 3000, { adventureId });
    expect(newPlaces([at("2026-06-01", "a"), at("2026-12-15", "a"), at("2026-12-16", "b"), at("2026-12-17", "b")], "2026-12-14", "2026-12-20")).toBe(1);
  });
});
