// Which hiking trails also show up as runs (lib/domain/good-run.ts).
import { describe, expect, it } from "vitest";

import type { Adventure } from "@/lib/domain/adventures";
import { asRun, goodRun } from "@/lib/domain/good-run";
import { NO_TERRAIN } from "@/lib/domain/terrain";

const MILE = 1.609344;
/** A trail by its miles and feet of climbing. */
const trail = (miles: number, feet: number, more: Partial<Adventure> = {}) =>
  ({
    id: "t",
    category: "hike",
    name: "A trail",
    description: null,
    distanceKm: miles * MILE,
    elevationGainM: feet / 3.28084,
    estDurationMinutes: 180,
    ...more,
  }) as Adventure;

describe("goodRun", () => {
  it("takes trails that climb up to 400 ft a mile", () => {
    expect(goodRun(trail(6, 700))).toBe(true);
    expect(goodRun(trail(5, 1990))).toBe(true);
    expect(goodRun(trail(5, 2050))).toBe(false);
    expect(goodRun(trail(3.6, 3150))).toBe(false); // Penguin Peak
  });
  it("needs a mile or more, done in a day", () => {
    expect(goodRun(trail(0.8, 50))).toBe(false);
    expect(goodRun(trail(1, 100))).toBe(true);
    expect(goodRun(trail(26, 1150, { estDurationMinutes: 660 }))).toBe(true);
    expect(goodRun(trail(36.7, 3100, { estDurationMinutes: 4320 }))).toBe(false);
  });
  it("says no when the numbers aren't known", () => {
    expect(goodRun(trail(5, 500, { elevationGainM: null }))).toBe(false);
    expect(goodRun(trail(5, 500, { distanceKm: null }))).toBe(false);
  });
  it("leaves out trails whose notes say you need your hands", () => {
    for (const description of [
      "A long rock scramble near the top.",
      "The last part climbs over rock with hands.",
      "Ladders and bridges along the lake.",
      "A narrow ridge of rock with steep drops.",
      "Steep and rocky up the gorge, then an easy fire road down.",
      "Bare rock and very strong wind near the top.",
    ])
      expect(goodRun(trail(5, 500, { description })), description).toBe(false);
    for (const description of ["No scrambling, just a wide path.", "A fire tower at the top.", "Starts near Rocky Mountain."])
      expect(goodRun(trail(5, 500, { description })), description).toBe(true);
  });
  it("believes people who checked the terrain", () => {
    const t = trail(5, 500);
    expect(goodRun(t, NO_TERRAIN)).toBe(true);
    expect(goodRun(t, { ...NO_TERRAIN, altitude: 3, exposure: 1, river: 1, snow: 1 })).toBe(true);
    expect(goodRun(t, { ...NO_TERRAIN, scramble: 1 })).toBe(false);
    expect(goodRun(t, { ...NO_TERRAIN, exposure: 2 })).toBe(false);
    expect(goodRun(t, { ...NO_TERRAIN, river: 2 })).toBe(false);
    expect(goodRun(t, { ...NO_TERRAIN, snow: 2 })).toBe(false);
  });
  it("is only about hikes", () => {
    for (const category of ["run", "bike", "climb", "ski"] as const) expect(goodRun(trail(5, 500, { category }))).toBe(false);
  });
});

describe("asRun", () => {
  it("is the same trail, sized as a run", () => {
    const hike = trail(8, 1000, { estDurationMinutes: 240 });
    const run = asRun(hike);
    expect(run).toMatchObject({ id: "t", category: "run", trailRun: true, distanceKm: hike.distanceKm });
    expect(run.estDurationMinutes).toBe(120);
    expect(hike.category).toBe("hike");
  });
  it("never shows less than half an hour", () => {
    expect(asRun(trail(1, 50)).estDurationMinutes).toBe(30);
  });
});
