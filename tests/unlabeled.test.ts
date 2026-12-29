import { describe, expect, it } from "vitest";

import { areaOf } from "@/lib/domain/adventures";
import { groupOverdue, oldUnlabeled } from "@/lib/domain/unlabeled";
import type { Rhythm } from "@/lib/validators/rhythm";

const today = "2026-12-27";
const rhythms = new Map<string, Rhythm>([
  ["daily", { type: "daily" } as Rhythm],
  ["once", { type: "single" } as Rhythm],
]);
const row = (activity_id: string, scheduled_for: string) => ({ id: activity_id + scheduled_for, activity_id, scheduled_for });

describe("days not marked yet", () => {
  const rows = [row("daily", "2026-12-26"), row("daily", "2026-12-20"), row("daily", "2026-12-19"), row("daily", "2026-11-29"), row("once", "2026-11-01"), row("daily", "2026-12-27"), row("gone", "2026-11-01")];
  it("groups by activity, newest first, and leaves today out", () => {
    expect(groupOverdue(rows, rhythms, today)).toEqual([
      { activityId: "daily", count: 4, oldest: "2026-11-29" },
      { activityId: "once", count: 1, oldest: "2026-11-01" },
    ]);
  });
  it("starting fresh keeps the last week and every one-time activity", () => {
    expect(oldUnlabeled(rows, rhythms, today).map((r) => r.scheduled_for)).toEqual(["2026-12-19", "2026-11-29"]);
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
