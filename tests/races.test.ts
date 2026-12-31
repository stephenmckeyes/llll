import { describe, expect, it } from "vitest";

import { askedRace, cleanRaces, eventWhen, isRaceFor, isRouteFor, RACE_KEYS, raceName, siteName, triLegs, type Raceable } from "@/lib/domain/races";

describe("which race someone means", () => {
  it("knows a half from a whole one, however it's written", () => {
    for (const t of [
      "1/2 marathon", "½ marathon", "1 / 2 Marathon", "half marathon", "Half-Marathon", "halfmarathon", "one-half marathon",
      "run my first 13.1", "Run a half marathon in May", "Chicago half marathon", "run a half", "semi-marathon",
    ])
      expect([t, askedRace(t)?.exact]).toEqual([t, "half"]);
    for (const t of ["marathon", "Run a marathon", "full marathon", "26.2 miles", "Chicago Marathon", "marathon in under 4 hours", "NYC marathon 2027"])
      expect([t, askedRace(t)?.exact]).toEqual([t, "marathon"]);
  });
  it("tells the triathlons apart, and a half Ironman from a half marathon", () => {
    const said = {
      "sprint triathlon": "tri_sprint",
      "Olympic tri": "tri_olympic",
      "half ironman": "tri_half",
      "1/2 Ironman": "tri_half",
      "70.3": "tri_half",
      "Ironman Lake Placid": "tri_full",
      "Iron Man": "tri_full",
      "140.6": "tri_full",
    };
    for (const [t, key] of Object.entries(said)) expect([t, askedRace(t)?.exact]).toEqual([t, key]);
    expect(askedRace("do a triathlon")).toMatchObject({ sport: "triathlon", exact: null });
    expect(askedRace("do a triathlon")?.keys).toHaveLength(4);
  });
  it("reads the numbers runners use", () => {
    const said = { "my first 5k": "5k", "10K": "10k", "run 10 km": "10k", "50k": "50k", "50 miler": "50mi", "100 miles": "100mi", "100-mile race": "100mi" };
    for (const [t, key] of Object.entries(said)) expect([t, askedRace(t)?.exact]).toEqual([t, key]);
    expect(askedRace("run an ultra")?.keys).toEqual(["50k", "50mi", "100k", "100mi"]);
  });
  it("leaves everything else alone", () => {
    for (const t of [
      "Mount Marathon", "climb Mt. Marathon", "movie marathon", "a marathon of Lord of the Rings", "bike 100 miles", "ride a century", "swim 5k",
      "hike 10 miles", "read 50 books", "learn Spanish", "half an hour of piano", "trip to Italy", "try skydiving", "save $5k", "run 7 miles", "",
    ])
      expect([t, askedRace(t)]).toEqual([t, null]);
  });
});

const place = (p: Partial<Raceable>): Raceable => ({
  category: "run", distanceKm: 42.2, elevationGainM: 200, estDurationMinutes: 300, eventUrl: "https://example.org", races: ["half", "marathon"], ...p,
});

describe("what fits", () => {
  const half = askedRace("half marathon")!;
  const full = askedRace("marathon")!;
  it("finds a half at a marathon that has one", () => {
    expect(isRaceFor(place({}), half)).toBe(true);
    expect(isRaceFor(place({ races: ["marathon"] }), half)).toBe(false);
    // Not a race without its own website.
    expect(isRaceFor(place({ eventUrl: null }), half)).toBe(false);
  });
  it("offers trails of about that length that are there any day", () => {
    const trail = { eventUrl: null, races: [], category: "hike", goodRun: true };
    expect(isRouteFor(place({ ...trail, distanceKm: 40 }), full)).toBe(true);
    expect(isRouteFor(place({ ...trail, distanceKm: 40 }), half)).toBe(false);
    expect(isRouteFor(place({ ...trail, distanceKm: 40, elevationGainM: 3000 }), full)).toBe(false);
    expect(isRouteFor(place({ ...trail, distanceKm: 40, estDurationMinutes: 3 * 1440 }), full)).toBe(false);
    expect(isRouteFor(place({ ...trail, goodRun: false, distanceKm: 40 }), full)).toBe(false);
    expect(isRouteFor(place({}), full)).toBe(false);
    expect(isRouteFor(place(trail), askedRace("triathlon")!)).toBe(false);
  });
});

it("says when it is, or when it usually is", () => {
  expect(eventWhen("2027-10-10", "2026-12-31")).toBe("Oct 10, 2027");
  expect(eventWhen("2026-10-11", "2026-12-31")).toBe("usually in October");
  expect(eventWhen(null, "2026-12-31")).toBeNull();
  expect(siteName("https://www.chicagomarathon.com/runners/")).toBe("chicagomarathon.com");
});

it("keeps only distances it knows, shortest first", () => {
  expect(cleanRaces(["marathon", "half", "half", "x"])).toEqual(["half", "marathon"]);
  expect(cleanRaces(null)).toEqual([]);
  for (const k of RACE_KEYS) expect(raceName(k)).toBeTruthy();
  expect(triLegs("tri_sprint")).toEqual({ swim: 750, bike: 20_000, run: 5_000 });
});
