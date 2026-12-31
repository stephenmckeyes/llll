import { describe, expect, it } from "vitest";

import { fitnessFrom } from "@/lib/domain/levels";
import { NO_TERRAIN, type Terrain } from "@/lib/domain/terrain";
import { inSeason, isColdSeason, weeklyPick } from "@/lib/domain/weekly-pick";

type Args = Parameters<typeof weeklyPick>[0];
type One = Args["adventures"][number];

const city = { name: "Somewhere, Utah", lat: 40, lng: -111 };
const one = (id: string, over: Partial<One> = {}): One => ({
  id,
  lat: 40.1,
  lng: -111,
  status: "approved",
  category: "hike",
  doneOn: null,
  prerequisites: [],
  certificates: [],
  skillLevel: "beginner",
  distanceKm: 5,
  elevationGainM: 150,
  estDurationMinutes: 120,
  climbGrade: null,
  skillMin: null,
  skillMax: null,
  hazardReports: [],
  ...over,
});
const pick = (adventures: One[], over: Partial<Args> = {}) =>
  weeklyPick({
    adventures,
    terrainOf: () => null,
    met: NO_TERRAIN,
    offered: new Set(),
    held: () => false,
    city,
    fitness: fitnessFrom([], "2026-07-01"),
    day: "2026-07-01",
    week: "2026-06-22",
    seed: "me",
    ...over,
  });

describe("weeklyPick", () => {
  it("offers something gentle when nothing is logged yet", () => {
    expect(pick([one("a")])).toMatchObject({ id: "a", fit: "easy" });
    expect(pick([one("a", { distanceKm: 25, elevationGainM: 1500 })])).toBeNull();
    expect(pick([one("a", { skillLevel: "expert" })])).toBeNull();
  });
  it("never repeats, and leaves out what's done, waiting, far or closed", () => {
    expect(pick([one("a")], { offered: new Set(["a"]) })).toBeNull();
    expect(pick([one("a", { doneOn: "2026-01-01" })])).toBeNull();
    expect(pick([one("a", { status: "pending" })])).toBeNull();
    expect(pick([one("a", { lat: 45 })])).toBeNull();
    expect(pick([one("a", { hazardReports: [{ on: "2026-06-30", hazards: ["closed"] }] })])).toBeNull();
  });
  it("needs its certificates and what has to come first", () => {
    const dive = one("a", { category: "scenic", certificates: ["scuba"] });
    expect(pick([dive])).toBeNull();
    expect(pick([dive], { held: () => true })?.id).toBe("a");
    expect(pick([one("a", { prerequisites: [{ id: "b", name: "B", kind: "required" }] })])).toBeNull();
  });
  it("gives the same one all week, and a day trip before a long drive", () => {
    const many = Array.from({ length: 12 }, (_, i) => one(`a${i}`));
    expect(pick(many)).toEqual(pick([...many].reverse()));
    expect(pick([one("far", { lat: 41.8 }), one("near")])?.id).toBe("near");
  });
  it("leaves out ground two steps harder than the person has been on", () => {
    const cliffs: Terrain = { ...NO_TERRAIN, exposure: 3 };
    expect(pick([one("a")], { terrainOf: () => cliffs })).toBeNull();
    expect(pick([one("a")], { terrainOf: () => cliffs, met: cliffs })?.id).toBe("a");
  });
});

describe("the season", () => {
  it("is the other way round down south, and never cold near the equator", () => {
    expect(isColdSeason("2026-01-10", 61)).toBe(true);
    expect(isColdSeason("2026-07-10", 61)).toBe(false);
    expect(isColdSeason("2026-07-10", -44)).toBe(true);
    expect(isColdSeason("2026-01-10", 20)).toBe(false);
  });
  it("keeps big hills and water out of winter, and skiing in it", () => {
    const jan = "2026-01-10";
    expect(inSeason({ category: "hike", lat: 61, elevationGainM: 900 }, jan, null)).toBe(false);
    expect(inSeason({ category: "hike", lat: 61, elevationGainM: 100 }, jan, null)).toBe(true);
    expect(inSeason({ category: "hike", lat: 61, elevationGainM: null }, jan, null)).toBe(false);
    expect(inSeason({ category: "surf", lat: 61, elevationGainM: null }, jan, null)).toBe(false);
    expect(inSeason({ category: "downhill", lat: 61, elevationGainM: null }, jan, null)).toBe(true);
    expect(inSeason({ category: "downhill", lat: 61, elevationGainM: null }, "2026-07-10", null)).toBe(false);
  });
});
