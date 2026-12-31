// lib/domain/my-levels.ts: starred first, then whatever they did last.

import { describe, expect, it } from "vitest";

import type { LevelResult } from "@/lib/domain/levels";
import { myLevelKeys } from "@/lib/domain/my-levels";

const run: LevelResult = {
  id: "r", kind: "run", date: "2026-12-01", distanceM: 5000, timeSec: 1500, climbM: null,
  packKg: null, grade: null, source: "manual", estimated: false, label: null, adventureId: null,
};
const hike: LevelResult = { ...run, id: "h", kind: "hike", date: "2026-12-10", distanceM: 12000, climbM: 600, timeSec: 14400 };
const none = { lifts: { sets: [], weights: [] }, steps: {}, todayStr: "2026-12-25" };

describe("which levels someone has", () => {
  it("shows none for someone who hasn't done or starred anything", () => {
    expect(myLevelKeys({ results: [], favorites: [], ...none })).toEqual([]);
  });
  it("puts the last one they did first, and a starred one before that", () => {
    const keys = myLevelKeys({ results: [run, hike], favorites: [], ...none });
    expect(keys[0]).toBe("hiking");
    expect(keys.length).toBeGreaterThan(1);
    const starred = myLevelKeys({ results: [run, hike], favorites: [keys[1]], ...none });
    expect(starred.slice(0, 2)).toEqual([keys[1], "hiking"]);
    expect(new Set(starred).size).toBe(starred.length);
  });
});
