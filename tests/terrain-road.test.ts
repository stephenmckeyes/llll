import { describe, expect, it } from "vitest";

import { roadTo, type RoadCandidate } from "@/lib/domain/road";
import { hardest, NO_TERRAIN, parseTerrain, terrainItems, terrainState } from "@/lib/domain/terrain";

const T = (o = {}) => ({ ...NO_TERRAIN, ...o });
const check = (userId: string, at: string, o = {}) => ({ userId, at, terrain: T(o) });

describe("terrain", () => {
  it("nobody checked is not the same as nothing there", () => {
    expect(terrainState(null, []).terrain).toBeNull();
    expect(terrainState(null, [check("a", "2026-01-01")]).terrain).toEqual(NO_TERRAIN);
  });
  it("shows the harder answer when people disagree", () => {
    const s = terrainState(null, [check("a", "2026-01-01", { river: 2 }), check("b", "2026-02-01")]);
    expect(s).toMatchObject({ people: 2, disputed: ["river"], settled: false });
    expect(s.terrain!.river).toBe(2);
  });
  it("uses each person's newest check", () => {
    const s = terrainState(null, [check("a", "2026-01-01", { river: 3 }), check("a", "2026-02-01", { river: 1 })]);
    expect(s).toMatchObject({ people: 1, disputed: [] });
    expect(s.terrain!.river).toBe(1);
  });
  it("an admin's answer replaces older checks; a newer one reopens it", () => {
    const settled = { terrain: T({ snow: 1 }), at: "2026-03-01" };
    expect(terrainState(settled, [check("a", "2026-02-01", { snow: 3 })])).toMatchObject({ people: 0, settled: true, disputed: [] });
    const s = terrainState(settled, [check("a", "2026-04-01", { snow: 3 })]);
    expect(s.disputed).toEqual(["snow"]);
    expect(s.terrain!.snow).toBe(3);
  });
  it("puts what's new to you first, then the worst", () => {
    const items = terrainItems(T({ scramble: 3, river: 1, snow: 2 }), T({ scramble: 3 }));
    expect(items.map((i) => [i.key, i.beyond])).toEqual([["snow", true], ["river", true], ["scramble", false]]);
  });
  it("needs every question answered", () => {
    expect(parseTerrain({ river: 1 })).toBeNull();
    expect(parseTerrain(T({ river: 4 }))).toBeNull();
    expect(hardest([null, T({ river: 1 }), T({ river: 3, snow: 1 })])).toEqual(T({ river: 3, snow: 1 }));
  });
});

describe("road", () => {
  const c = (id: string, effort: number | null, o: Partial<RoadCandidate> = {}): RoadCandidate => ({
    id, effort, lat: 61, lng: -149, terrain: null, done: false, prerequisites: [], ...o,
  });
  const cat = [c("a", 7), c("b", 10), c("c", 15), c("d", 22), c("e", 33), c("big", 50)];
  it("builds up in even steps, easiest first", () => {
    const r = roadTo(cat[5], cat, { effort: 6, terrain: T() });
    expect(r.steps.length).toBeGreaterThanOrEqual(3);
    expect(r.steps).toEqual([...r.steps].sort());
    expect(r.steps).not.toContain("big");
  });
  it("is empty when you're already there", () => {
    expect(roadTo(cat[5], cat, { effort: 45, terrain: T() })).toEqual({ steps: [], gaps: [] });
  });
  it("skips done, far away and harder-terrain outings", () => {
    const odd = [c("done", 15, { done: true }), c("far", 15, { lat: 40 }), c("cliff", 15, { terrain: T({ exposure: 3 }) }), cat[5]];
    expect(roadTo(cat[5], odd, { effort: 6, terrain: T() }).steps).toEqual([]);
  });
  it("meets the goal's terrain on something easier, or says it can't", () => {
    const goal = c("goal", 20, { terrain: T({ river: 2, snow: 1 }) });
    const r = roadTo(goal, [goal, c("r1", 9, { terrain: T({ river: 1 }) }), c("r2", 8, { terrain: T({ river: 2 }) })], { effort: 18, terrain: T() });
    expect(r).toEqual({ steps: ["r1"], gaps: ["snow"] });
  });
  it("keeps the adventure's own prerequisites", () => {
    const goal = c("goal", 20, { prerequisites: ["a", "gone"] });
    expect(roadTo(goal, [goal, cat[0]], { effort: 18, terrain: T() }).steps).toEqual(["a"]);
  });
});
