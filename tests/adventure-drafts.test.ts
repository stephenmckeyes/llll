// The drafts for races, swims, ski routes, rivers and climbs (scripts/data/more-types.json):
// every one has to be a real place, with its numbers and where they came from, and only once.
import fs from "fs";
import { describe, expect, it } from "vitest";

import { areaOf, haversineKm, isState, parseAdventureInput } from "@/lib/domain/adventures";
import { draft } from "../scripts/import-trails.mjs";

type Entry = {
  name: string;
  cat: string;
  lat: number;
  lng: number;
  km?: number;
  miles?: number;
  min?: number;
  max?: number;
  grade?: string;
  easy?: boolean;
  sources?: { name: string; url: string }[];
};
const DATA = "scripts/data";
const read = (file: string): Entry[] => {
  const list: unknown = JSON.parse(fs.readFileSync(`${DATA}/${file}`, "utf8"));
  return Array.isArray(list) ? list : [];
};
const NEW = "more-types.json";
const entries = read(NEW);
const before = fs
  .readdirSync(DATA)
  .filter((f) => f.endsWith(".json") && f !== NEW)
  .flatMap(read);

const lengthOf = (t: Entry) => t.km ?? (t.miles ? t.miles * 1.609344 : null);
/** The same kind of thing in the same spot, unless one is clearly longer (a 10K and a marathon). */
function sameThing(a: Entry, b: Entry) {
  if (a.cat !== b.cat || haversineKm(a, b) > 2) return false;
  const [x, y] = [lengthOf(a), lengthOf(b)];
  return x === null || y === null || Math.max(x, y) / Math.min(x, y) < 1.5;
}

describe("drafts for races, swims, ski routes, rivers and climbs", () => {
  it.each(entries.map((t) => [t.name, t] as const))("%s", (_, t) => {
    expect(t.sources?.length).toBeGreaterThan(0);
    for (const s of t.sources!) {
      expect(s.name.trim()).not.toBe("");
      expect(new URL(s.url).protocol).toBe("https:");
    }

    // What its type is measured by.
    if (t.cat === "climb") expect(t.grade).toBeTruthy();
    else expect(lengthOf(t)).toBeGreaterThan(0);
    if (t.cat === "paddle") expect(t.min).toBeLessThanOrEqual(t.max!);
    else expect(["run", "swim", "ski", "climb"]).toContain(t.cat);

    // The app would take it as it is, and it lands in a US state.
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
      estDurationMinutes: d.est_duration_minutes ?? null,
      climbGrade: d.climb_grade ?? null,
      gear: d.gear,
      skillMin: d.skill_min ?? null,
      skillMax: d.skill_max ?? null,
      minPeople: 1,
      prerequisites: [],
      otherInfo: d.other_info,
    });
    expect(parsed.ok ? "" : parsed.error).toBe("");
    expect(isState(areaOf({ locationLabel: d.location_label, lat: d.lat, lng: d.lng }))).toBe(true);
    expect(t.lat).toBeGreaterThan(24);
    expect(t.lng).toBeLessThan(-66);
    for (const s of t.sources!) expect(d.other_info).toContain(s.url);

    // "Beginner" is what someone new gets suggested. Rivers go by their class instead.
    if (t.cat !== "paddle" && !t.easy) expect(d.skill_level).not.toBe("beginner");
  });

  it("has nothing twice", () => {
    expect(new Set(entries.map((t) => t.name.toLowerCase())).size).toBe(entries.length);
    const twice = entries.flatMap((a, i) =>
      [...entries.slice(i + 1), ...before].filter((b) => sameThing(a, b)).map((b) => `${a.name} = ${b.name}`)
    );
    expect(twice).toEqual([]);
  });
});
