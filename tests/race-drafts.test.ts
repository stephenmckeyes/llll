// The organized races and triathlons (scripts/data/races.json): each one links to its organizer,
// says which distances it has, and is found by someone who types that distance.
import fs from "fs";
import { describe, expect, it } from "vitest";

import { haversineKm, parseAdventureInput, type Adventure } from "@/lib/domain/adventures";
import { askedRace, isRaceFor, raceName, type RaceKey } from "@/lib/domain/races";
import { draft } from "../scripts/import-trails.mjs";

type Race = { name: string; cat: string; lat: number; lng: number; km?: number; site?: string; on?: string; races: RaceKey[]; about: string };
const DATA = "scripts/data";
const read = (f: string): Race[] => {
  const list: unknown = JSON.parse(fs.readFileSync(`${DATA}/${f}`, "utf8"));
  return Array.isArray(list) ? list : [];
};
const races = read("races.json");
const others = fs.readdirSync(DATA).filter((f) => f.endsWith(".json") && f !== "races.json").flatMap(read);

describe("race drafts", () => {
  it.each(races.map((t) => [t.name, t] as const))("%s", (_, t) => {
    const d = draft(t);
    const parsed = parseAdventureInput({
      name: d.name,
      description: d.description,
      category: d.category,
      locationLabel: d.location_label,
      lat: d.lat,
      lng: d.lng,
      skillLevel: d.skill_level,
      equipment: [],
      distanceKm: d.distance_km,
      elevationGainM: d.elevation_gain_m,
      estDurationMinutes: d.est_duration_minutes,
      minPeople: 1,
      prerequisites: [],
      otherInfo: d.other_info,
      eventUrl: d.event_url,
      eventOn: d.event_on,
      races: d.races,
    });
    expect(parsed.ok ? "" : parsed.error).toBe("");
    if (!parsed.ok) return;
    // Nothing was dropped on the way: every distance is one the app knows, for its own sport.
    expect(parsed.value.eventUrl).toBe(t.site);
    expect([...parsed.value.races].sort()).toEqual([...t.races].sort());
    expect(t.races.every((r) => r.startsWith("tri_") === (t.cat === "triathlon"))).toBe(true);
    expect(t.races.length).toBeGreaterThan(0);
    if (t.cat === "run") expect(t.km).toBeGreaterThan(0);
    expect(t.about.length).toBeGreaterThan(20);

    // Someone who types one of its distances is offered it.
    for (const r of t.races) {
      const asked = askedRace(raceName(r));
      expect(asked && isRaceFor(parsed.value as unknown as Adventure, asked), raceName(r)).toBe(true);
    }
  });

  it("has nothing twice, here or in the other lists", () => {
    expect(new Set(races.map((t) => t.name.toLowerCase())).size).toBe(races.length);
    const words = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, "");
    const twice = races.flatMap((a) =>
      others.filter((b) => b.cat === a.cat && (words(a.name) === words(b.name) || (haversineKm(a, b) < 2 && a.km === b.km))).map((b) => `${a.name} = ${b.name}`)
    );
    expect(twice).toEqual([]);
  });
});
