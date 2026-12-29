// Gear and certificates (lib/domain/kit.ts, migration 0123).
import { describe, expect, it } from "vitest";

import {
  CERTIFICATES,
  GEAR,
  NEEDS,
  byExpiry,
  certificateState,
  cleanGear,
  gearFor,
  hasGear,
  holds,
  missingGear,
  toRenew,
  usualExpiry,
  usualGear,
  type Certificate,
} from "@/lib/domain/kit";

const today = "2026-12-29";
const cert = (kind: string, expiresOn: string | null = null, extra: Partial<Certificate> = {}): Certificate => ({
  id: kind,
  kind,
  name: null,
  earnedOn: null,
  expiresOn,
  dismissed: false,
  ...extra,
});

describe("gear", () => {
  const trip = (category: Parameters<typeof usualGear>[0]["category"], extra = {}) =>
    usualGear({ category, estDurationMinutes: 240, ...extra });

  it("has no two things with one key or name", () => {
    for (const list of [NEEDS, CERTIFICATES]) {
      expect(new Set(list.map((x) => x.key)).size).toBe(list.length);
      expect(new Set(list.map((x) => x.name)).size).toBe(list.length);
    }
  });
  it("knows what each type usually takes", () => {
    expect(trip("hike")).toEqual([]);
    expect(trip("hike", { estDurationMinutes: 4320 })).toEqual(["tent", "sleep", "stove", "pack"]);
    // One full day isn't a night out.
    expect(trip("hike", { estDurationMinutes: 1440 })).toEqual([]);
    expect(trip("ski")).toEqual(["xc_skis"]);
    expect(trip("downhill")).toEqual(["downhill"]);
    expect(trip("bike")).toEqual(["bike"]);
    expect(trip("bike", { skillMin: 3 })).toEqual(["mtb"]);
    expect(trip("climb")).toEqual([]);
    expect(trip("climb", { climbGrade: "5.6" })).toContain("rope");
    expect(trip("paddle", { skillMin: 1 })).toEqual(["boat", "pfd"]);
    expect(trip("paddle", { skillMin: 3 })).toEqual(["ww_boat", "pfd"]);
    expect(trip("skydive")).toEqual([]);
  });
  it("lets an entry say otherwise, including nothing at all", () => {
    const a = { category: "surf" as const, estDurationMinutes: null };
    expect(gearFor({ ...a, gear: null })).toEqual(["surfboard"]);
    expect(gearFor({ ...a, gear: ["surfboard", "wetsuit"] })).toEqual(["surfboard", "wetsuit"]);
    expect(gearFor({ ...a, gear: [] })).toEqual([]);
  });
  it("accepts any of the things that do the job", () => {
    expect(hasGear("bike", ["gravel_bike"])).toBe(true);
    expect(hasGear("downhill", ["snowboard"])).toBe(true);
    expect(hasGear("mtb", ["road_bike"])).toBe(false);
    expect(missingGear(["boat", "pfd"], ["sup"])).toEqual(["pfd"]);
  });
  it("only owns things that exist", () => {
    // "bike" can be needed, but what you own is a road, gravel or mountain bike.
    expect(cleanGear(["tent", "bike", "spaceship", "tent"])).toEqual(["tent"]);
    expect(cleanGear(null)).toEqual([]);
    expect(cleanGear(GEAR.map((g) => g.key))).toHaveLength(GEAR.length);
  });
});

describe("certificates", () => {
  it("is good through its last day, and warns 60 days ahead", () => {
    const at = (d: string | null) => certificateState({ expiresOn: d }, today);
    expect(at(null)).toBe("current");
    expect(at("2026-12-28")).toBe("expired");
    expect(at("2026-12-29")).toBe("soon");
    expect(at("2027-02-27")).toBe("soon");
    expect(at("2027-02-28")).toBe("current");
  });
  it("works out the usual last day, also at a month's end", () => {
    expect(usualExpiry("first_aid", "2026-03-15")).toBe("2028-03-15");
    expect(usualExpiry("first_aid", "2024-02-29")).toBe("2026-02-28");
    expect(usualExpiry("avalanche1", "2026-03-15")).toBeNull();
    expect(usualExpiry("first_aid", "")).toBeNull();
  });
  it("counts a higher one as the lower one, and tells expired from never had", () => {
    expect(holds("open_water", [cert("advanced_diver")], today)).toBe("yes");
    expect(holds("advanced_diver", [cert("open_water")], today)).toBe("no");
    expect(holds("first_aid", [cert("first_aid", "2026-01-01")], today)).toBe("expired");
    expect(holds("first_aid", [cert("first_aid", "2026-01-01"), cert("first_aid", "2027-12-01")], today)).toBe("yes");
  });
  it("reminds about the soonest first, and not about dismissed ones", () => {
    const mine = [
      cert("wfa"),
      cert("drone", "2027-01-20"),
      cert("first_aid", "2026-11-01"),
      cert("lifeguard", "2026-12-30", { dismissed: true }),
      cert("wfr", "2028-01-01"),
    ];
    expect(toRenew(mine, today).map((c) => c.kind)).toEqual(["first_aid", "drone"]);
    expect([...mine].sort(byExpiry).at(-1)!.kind).toBe("wfa");
  });
});
