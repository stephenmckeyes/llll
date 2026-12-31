import { describe, expect, it } from "vitest";

import { areaOf } from "@/lib/domain/adventures";
import { pastDays } from "@/lib/domain/unlabeled";
import type { Rhythm } from "@/lib/validators/rhythm";

const today = "2026-12-27";
const rhythms = new Map<string, Rhythm>([
  ["daily", { type: "daily" }],
  ["thrice", { type: "frequency", count: 3, perCount: 1, perUnit: "weeks" }],
  ["once", { type: "single" }],
  ["later", { type: "single" }],
]);
const row = (activity_id: string, scheduled_for: string) => ({ id: activity_id + scheduled_for, activity_id, scheduled_for });

describe("days not marked yet", () => {
  const groups = pastDays(
    [
      row("thrice", "2026-12-14"),
      row("thrice", "2026-12-21"),
      row("daily", "2026-12-26"),
      row("daily", "2026-11-29"),
      row("daily", "2026-12-27"),
      row("once", "2026-11-01"),
      row("later", "2026-12-02"),
      row("gone", "2026-11-01"),
    ],
    rhythms,
    today
  );
  it("puts one-time things first, the latest on top, then what repeats", () => {
    expect(groups.map((g) => [g.activityId, g.repeats])).toEqual([
      ["later", false],
      ["once", false],
      ["daily", true],
      ["thrice", true],
    ]);
  });
  it("leaves today and a week that isn't over out, and lists the oldest day first", () => {
    expect(groups[2].days.map((d) => d.day)).toEqual(["2026-11-29", "2026-12-26"]);
    expect(groups[3].days.map((d) => d.day)).toEqual(["2026-12-20"]);
  });
});

describe("areaOf", () => {
  const at = (locationLabel: string, lat = 40, lng = -90) => areaOf({ locationLabel, lat, lng });
  it("reads the state from the place name", () => {
    expect(at("Central Park, New York, New York")).toBe("New York");
    expect(at("Lake City, Virginia, 24060, United States")).toBe("Virginia");
    expect(at("Harpers Ferry, West Virginia")).toBe("West Virginia");
    expect(at("Glen Alps trailhead, Anchorage", 61.1, -149.7)).toBe("Alaska");
    expect(at("Somewhere", 48, 2)).toBe("Elsewhere");
  });
  it("reads the country everywhere else", () => {
    expect(at("Empuriabrava, Spain", 42, 3)).toBe("Spain");
    expect(at("Gimli, Manitoba, Canada", 50, -97)).toBe("Canada");
    expect(at("Main Street 12, 60311", 50, 8)).toBe("Elsewhere");
  });
});
