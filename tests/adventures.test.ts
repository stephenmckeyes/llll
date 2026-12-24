// Tests for lib/domain/adventures.ts — the pure helpers behind the catalog,
// the calendar copy and sharing (migrations 0096 / 0097).
import { describe, expect, it } from "vitest";

import {
  adventureEndDate,
  adventureInvitationNotes,
  formatDuration,
  haversineKm,
  invitationSkill,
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

  it("maps expert onto the invitation levels and keeps the rest", () => {
    expect(invitationSkill("expert")).toBe("advanced");
    expect(invitationSkill("beginner")).toBe("beginner");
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
