// Tests for lib/domain/adventures.ts — the pure helpers behind the catalog,
// the calendar copy and sharing (migrations 0096 / 0097).
import { describe, expect, it } from "vitest";

import {
  adventureEndDate,
  adventureInvitationNotes,
  daysAgoLabel,
  describeAdventureChanges,
  diffAdventureInput,
  formatDuration,
  haversineKm,
  isFreshCondition,
  adventureBasics,
  groupByPlace,
  parseAdventureInput,
  unmetPrereqs,
} from "@/lib/domain/adventures";

describe("adventures", () => {
  it("adventureEndDate spans one calendar day per 24 h, across month ends", () => {
    expect(adventureEndDate("2026-12-24", null)).toBe(null);
    expect(adventureEndDate("2026-12-24", 180)).toBe(null);
    expect(adventureEndDate("2026-12-24", 1440)).toBe(null);
    expect(adventureEndDate("2026-12-30", 3 * 1440)).toBe("2027-01-01");
    expect(adventureEndDate("2026-12-24", 1441)).toBe("2026-12-25");
  });

  it("sums an outing up as distance and climb, else its length", () => {
    const a = { distanceKm: 5, elevationGainM: 386, estDurationMinutes: 180 };
    expect(adventureBasics(a, "mi")).toBe("3.1 mi · 1,266 ft up");
    expect(adventureBasics({ ...a, elevationGainM: 0 }, "km")).toBe("5 km");
    expect(adventureBasics({ ...a, distanceKm: null, elevationGainM: null }, "km")).toBe("3 h");
  });

  it("puts outings from one trailhead on one dot", () => {
    const at = (id: string, lat: number, lng: number) => ({ id, lat, lng });
    const g = groupByPlace([at("a", 61.103, -149.683), at("b", 61.2, -149.5), at("c", 61.1035, -149.6835)]);
    expect(g.map((x) => x.map((p) => p.id))).toEqual([["a", "c"], ["b"]]);
  });

  it("invitation notes list gear then description", () => {
    expect(adventureInvitationNotes({ equipment: ["Rope", "Helmet"], description: "Up." })).toBe(
      "Bring: Rope, Helmet\n\nUp."
    );
    expect(adventureInvitationNotes({ equipment: [], description: null })).toBe("");
  });

  it("only required, not-done prerequisites block", () => {
    const prerequisites = [
      { id: "a", name: "A", kind: "required" as const },
      { id: "b", name: "B", kind: "required" as const },
      { id: "c", name: "C", kind: "recommended" as const },
    ];
    expect(unmetPrereqs({ prerequisites }, new Set(["a"])).map((p) => p.id)).toEqual(["b"]);
  });

  it("validates a submission and formats lengths / distances", () => {
    const base = {
      name: " Peak ", category: "hike", locationLabel: "Park", lat: 61, lng: -149,
      skillLevel: "beginner", equipment: ["Rope", " Rope "], minPeople: 1, prerequisites: [],
    };
    const ok = parseAdventureInput(base);
    expect(ok.ok && [ok.value.name, ok.value.equipment, ok.value.distanceKm]).toEqual(["Peak", ["Rope"], null]);
    expect(parseAdventureInput({ ...base, lat: undefined })).toEqual({ ok: false, error: "Drop a pin on the map." });
    expect(formatDuration(150)).toBe("2.5 h");
    expect(formatDuration(3 * 1440)).toBe("3 days");
    expect(Math.round(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }))).toBe(111);
  });
});

describe("suggested edits", () => {
  const base = {
    name: "Loop",
    description: null,
    category: "hike" as const,
    locationLabel: "Park",
    lat: 10,
    lng: 20,
    skillLevel: "beginner" as const,
    skillNotes: null,
    equipment: ["Boots"],
    distanceKm: 5,
    elevationGainM: 100,
    climbGrade: null,
  estDurationMinutes: 125,
    minPeople: 1,
    otherInfo: null,
    prerequisites: [{ id: "a", kind: "required" as const }],
  };
  it("ignores unit round-trip drift on untouched fields", () => {
    expect(
      diffAdventureInput(base, { ...base, distanceKm: 5.01, estDurationMinutes: 126 })
    ).toEqual({});
  });
  it("keeps only real changes, and moves the pin as one", () => {
    expect(diffAdventureInput(base, { ...base, name: "Big Loop", lat: 10.5 })).toEqual({
      name: "Big Loop",
      lat: 10.5,
      lng: 20,
    });
    expect(
      diffAdventureInput(base, { ...base, prerequisites: [{ id: "a", kind: "recommended" }] })
    ).toHaveProperty("prerequisites");
  });
  it("describes changes for the reviewer", () => {
    const rows = describeAdventureChanges(base, { minPeople: 3, equipment: [] }, () => "X");
    expect(rows).toEqual([
      { label: "Equipment", from: "Boots", to: "—" },
      { label: "People needed", from: "1", to: "3" },
    ]);
  });
  it("labels report age across a month boundary", () => {
    expect(daysAgoLabel("2026-11-30", "2026-12-01")).toBe("yesterday");
    expect(daysAgoLabel("2026-11-01", "2026-12-01")).toBe("30 days ago");
    expect(isFreshCondition("2026-11-01", "2026-12-01")).toBe(false);
  });
});
