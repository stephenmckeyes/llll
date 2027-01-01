import { describe, expect, it } from "vitest";

import { findPlaces, type Findable } from "@/lib/domain/find-places";

const at = (name: string, p: Partial<Findable> = {}): Findable => ({
  name, place: "Anchorage, Alaska", lat: 61.2, lng: -149.9, category: "run", distanceKm: null, elevationGainM: null, estDurationMinutes: null, eventUrl: null, eventOn: null, races: [], ...p,
});
const race = (name: string, races: Findable["races"], p: Partial<Findable> = {}) => at(name, { eventUrl: "https://example.org", races, ...p });
const list = [
  race("RunFest", ["5k", "half", "marathon"]),
  race("Portland Marathon", ["half", "marathon"], { place: "Portland, Oregon", lat: 45.5, lng: -122.7 }),
  race("Western States 100", ["100mi"], { lat: 39.2, lng: -120.2 }),
  race("Gold Nugget Triathlon", ["tri_sprint"], { category: "triathlon" }),
  at("Chicago Lakefront Trail", { category: "bike", distanceKm: 29, lat: 41.9, lng: -87.6, place: "Chicago, Illinois" }),
  at("Chicago Marathon", { distanceKm: 42.2, elevationGainM: 74, lat: 41.9, lng: -87.6, place: "Chicago, Illinois" }),
  at("Hellgate 100K", { distanceKm: 107, lat: 37.6, lng: -79.5 }),
  at("Mount Marathon Race", { distanceKm: 5, elevationGainM: 899, lat: 60.1, lng: -149.4 }),
  at("Coastal Trail", { category: "hike", goodRun: true, distanceKm: 40, elevationGainM: 100 }),
  at("Lost Lake", { category: "hike", distanceKm: 24, elevationGainM: 700 }),
];
const here = { lat: 61.2, lng: -149.9 };
const find = (t: string) => {
  const f = findPlaces(list, t, here, "2026-12-31");
  return { races: f.races.map((p) => p.name), routes: f.routes.map((p) => p.name), named: f.named.map((p) => p.name) };
};

describe("what the planner's box offers", () => {
  it("lists races nearest first, then a route that long", () => {
    expect(find("run a marathon")).toEqual({ races: ["RunFest", "Portland Marathon"], routes: ["Coastal Trail", "Chicago Marathon"], named: [] });
    expect(find("portland marathon").races[0]).toBe("Portland Marathon");
  });
  it("puts the one they named first, once, and nothing from another sport", () => {
    const f = find("Chicago marathon");
    expect(f.named).toEqual(["Chicago Marathon"]);
    expect(f.routes).toEqual(["Coastal Trail"]);
  });
  it("takes a number as the distance, not a name", () => {
    expect(find("100 mile race")).toEqual({ races: ["Western States 100"], routes: [], named: [] });
  });
  it("knows Mount Marathon is a place, not a marathon", () => {
    expect(find("mount marathon").named[0]).toBe("Mount Marathon Race");
    expect(find("Mount Marathon").races).toEqual([]);
  });
  it("plans a hiking trail as a run when they asked to run", () => {
    expect(findPlaces(list, "marathon", here, "2026-12-31").routes[0].category).toBe("run");
  });
  it("finds places by name, and nothing for anything else", () => {
    expect(find("lost lake").named).toEqual(["Lost Lake"]);
    expect(find("learn Spanish")).toEqual({ races: [], routes: [], named: [] });
  });
});
