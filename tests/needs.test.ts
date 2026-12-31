import { describe, expect, it } from "vitest";

import { fitnessFrom, outlook, type LevelResult } from "@/lib/domain/levels";
import { needsOf } from "@/lib/domain/needs";

const today = "2026-12-31";
const did = (kind: LevelResult["kind"], km: number, climbM = 0): LevelResult =>
  ({ id: `${kind}${km}`, kind, date: "2026-12-20", distanceM: km * 1000, timeSec: null, climbM, packKg: null, estimated: false, source: "workout", grade: null, adventureId: null, name: null }) as unknown as LevelResult;
const place = (category: string, more = {}) => ({ category, distanceKm: 15, elevationGainM: 1000, estDurationMinutes: 400, ...more });

describe("what a mission takes", () => {
  it("puts a hike next to the biggest day so far", () => {
    const [n] = needsOf(outlook(place("hike"), fitnessFrom([did("hike", 6, 200)], today))!, "mi");
    expect(n).toMatchObject({ key: "hiking", name: "Hiking" });
    expect(Number(n.mine) / 99).toBeCloseTo(n.share);
    expect(n.mark).toBeGreaterThan(n.share);
    expect(n.takes).toBe(`Takes about level ${Math.round(n.mark * 99)}`);
  });
  it("asks for nothing when nothing's on record", () => {
    const [n] = needsOf(outlook(place("run"), fitnessFrom([], today))!, "km");
    expect(n).toMatchObject({ key: "distance", mine: null, share: 0 });
  });
  it("compares a swim by distance, and a ski area by its easiest runs", () => {
    const swim = needsOf(outlook(place("swim", { distanceKm: 2 }), fitnessFrom([did("swim", 1)], today))!, "km", 2000);
    expect(swim).toMatchObject([{ key: "swimming", mine: "1 km", share: 0.5, mark: 1 }]);
    const ski = needsOf(outlook(place("downhill", { distanceKm: null, skillMin: 1, skillMax: 4 }), fitnessFrom([], today, { downhill: 2 }))!, "km");
    expect(ski).toMatchObject([{ key: "downhill", share: 0.4, mark: 0.2 }]);
  });
});
