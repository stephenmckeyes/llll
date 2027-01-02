// The saved city (lib/domain/city.ts, migration 0124).
import { describe, expect, it } from "vitest";

import { areasMatching, citiesFrom, cityFrom, shortCity } from "@/lib/domain/city";

describe("a saved city", () => {
  const row = (address: Record<string, string>, name = "x") => ({ name, lat: "61.21756", lon: "-149.85837", address });
  it("is named the way people say it", () => {
    expect(cityFrom(row({ city: "Anchorage", state: "Alaska", country: "United States", country_code: "us" }))).toEqual({
      name: "Anchorage, Alaska",
      lat: 61.22,
      lng: -149.86,
    });
    expect(cityFrom(row({ town: "Annecy", state: "Auvergne-Rhône-Alpes", country: "France", country_code: "fr" }))!.name).toBe(
      "Annecy, France"
    );
    expect(cityFrom(row({}, "Atlantis"))!.name).toBe("Atlantis");
  });
  it("drops places with no position and repeats", () => {
    expect(cityFrom({ name: "Nowhere" })).toBeNull();
    const a = row({ city: "Springfield", state: "Ohio", country_code: "us" });
    const b = row({ city: "Springfield", state: "Illinois", country_code: "us" });
    expect(citiesFrom([a, a, b, { name: "Nowhere" }]).map((c) => c.name)).toEqual(["Springfield, Ohio", "Springfield, Illinois"]);
  });
  it("shares its box with states and countries", () => {
    const areas = ["Arkansas", "Canada", "Kansas"];
    expect(areasMatching(areas, "")).toEqual(areas);
    expect(areasMatching(areas, " kansas ")).toEqual(["Kansas", "Arkansas"]);
    expect(areasMatching(areas, "Denver")).toEqual([]);
  });
  it("is short on a button", () => {
    expect(shortCity({ name: "Anchorage, Alaska", lat: 0, lng: 0 })).toBe("Anchorage");
  });
});
