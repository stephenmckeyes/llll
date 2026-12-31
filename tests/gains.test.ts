import { describe, expect, it } from "vitest";

import { gainsFrom, openedBy, type NearAdventure } from "@/lib/domain/gains";
import type { LevelResult } from "@/lib/domain/levels";

const today = "2026-12-31";
const none = { sets: [], weights: [] };
const hike = (id: string, km: number, climbM: number, date = "2026-12-31"): LevelResult =>
  ({ id, kind: "hike", date, distanceM: km * 1000, timeSec: null, climbM, packKg: null, estimated: false, source: "workout", grade: null, label: null, adventureId: null }) as unknown as LevelResult;
const base = { completionId: "new", lifts: none, steps: {}, today, unit: "mi" as const, mission: null };
const peak = { name: "Wolverine Peak", goal: { category: "hike", distanceKm: 15, elevationGainM: 1080, estDurationMinutes: 400 } };
const spot = (id: string, distanceKm: number, elevationGainM: number, lat = 61.2): NearAdventure => ({ id, name: id, category: "hike", distanceKm, elevationGainM, estDurationMinutes: 200, lat, lng: -149.9 });

describe("what a workout changed", () => {
  it("shows the climb toward the mission, once", () => {
    const rows = gainsFrom({ ...base, results: [hike("old:x:1", 5, 100), hike("new:x:1", 9, 400)], mission: peak });
    expect(rows.map((r) => r.key)).toEqual(["hiking"]);
    expect(rows[0].from).toBeLessThan(rows[0].to);
    expect(rows[0].to).toBeLessThan(rows[0].mark!);
    expect(rows[0].note).toMatch(/^Wolverine Peak: takes about level \d+$/);
    expect(Number(rows[0].was)).toBeLessThan(Number(rows[0].now));
  });
  it("says so when it's as big as the mission", () => {
    expect(gainsFrom({ ...base, results: [hike("new:x:1", 16, 1100)], mission: peak })[0].note).toBe("As big as Wolverine Peak takes");
  });
  it("says nothing about a smaller one than before", () => {
    expect(gainsFrom({ ...base, results: [hike("old:x:1", 12, 600), hike("new:x:1", 5, 0)], mission: peak })).toEqual([]);
    expect(gainsFrom({ ...base, results: [hike("old:x:1", 12, 600), hike("new:x:1", 5, 0)] })).toEqual([]);
  });
  it("counts a first one, and one after a year off, as a start", () => {
    expect(gainsFrom({ ...base, results: [hike("new:x:1", 5, 0)] })[0]).toMatchObject({ key: "hiking", was: null, from: 0, note: "Your first level here" });
    expect(gainsFrom({ ...base, results: [hike("old:x:1", 20, 900, "2024-01-01"), hike("new:x:1", 5, 0)] })[0]).toMatchObject({ was: null, from: 0 });
  });
  it("shows the lift that went up most", () => {
    const set = (id: string, lift: string, kg: number, date = today) => ({ id, date, lift, reps: 5, kg, source: "workout" as const, label: null });
    const rows = gainsFrom({
      ...base,
      results: [],
      lifts: { sets: [set("old:squat:1", "Squat", 60, "2026-12-01"), set("new:squat:1", "Squat", 80), set("new:bench:1", "Bench press", 40)], weights: [] },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.emoji === "🏋️" && r.to > r.from)).toBe(true);
    expect(gainsFrom({ ...base, results: [], lifts: { sets: [set("old:squat:1", "Squat", 80), set("new:squat:1", "Squat", 60)], weights: [] } })).toEqual([]);
  });
});

describe("adventures it brought into reach", () => {
  const results = [hike("old:x:1", 4, 0), hike("new:x:1", 14, 900)];
  const x = { completionId: "new", results, steps: {}, today, done: new Set<string>() };
  const adventures = [spot("easy", 3, 0), spot("mid", 9, 500), spot("big", 13, 800), spot("huge", 40, 3000), spot("far", 12, 700, 40)];
  it("names the biggest nearby ones that weren't before, and leaves out what's done", () => {
    const city = { lat: 61.2, lng: -149.9 };
    expect(openedBy({ ...x, adventures, city })).toEqual({ count: 2, near: [{ id: "big", name: "big" }, { id: "mid", name: "mid" }] });
    expect(openedBy({ ...x, adventures, city, done: new Set(["big"]) }).near).toEqual([{ id: "mid", name: "mid" }]);
  });
  it("only counts without a city", () => {
    expect(openedBy({ ...x, adventures, city: null })).toEqual({ count: 3, near: [] });
  });
});
