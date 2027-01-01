import { describe, expect, it } from "vitest";

import { areaOf } from "@/lib/domain/adventures";
import { pastDays, unlabeledHref, unlabeledInfo, weeksBack } from "@/lib/domain/unlabeled";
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

describe("where the Unlabeled button goes", () => {
  const info = (...rows: Array<ReturnType<typeof row>>) => unlabeledInfo(rows, rhythms, today);
  it("goes to the first one on the calendar when it's only a day or two", () => {
    const i = info(row("daily", "2026-12-26"), row("daily", "2026-12-25"), row("once", "2026-12-25"));
    expect(i).toMatchObject({ count: 3, oldestDate: "2026-12-25" });
    expect(i.few?.map((x) => x.day)).toEqual(["2026-12-25", "2026-12-25", "2026-12-26"]);
    expect(unlabeledHref(i)).toBe("/?view=day&date=2026-12-25");
  });
  it("counts days, not how long ago they were", () => {
    expect(unlabeledHref(info(row("once", "2026-11-01")))).toBe("/?view=day&date=2026-11-01");
  });
  it("opens the page once it's more than two days", () => {
    const i = info(row("daily", "2026-12-26"), row("daily", "2026-12-25"), row("daily", "2026-12-24"));
    expect(i).toMatchObject({ count: 3, oldestDate: "2026-12-24", few: null });
    expect(unlabeledHref(i)).toBe("/catch-up");
  });
  it("has nothing to say when everything is marked", () => {
    expect(info(row("daily", today), row("thrice", "2026-12-21"))).toEqual({ count: 0, oldestDate: null, few: [] });
  });
});

describe("weeksBack", () => {
  it("is the seven days before today", () => {
    expect(weeksBack(today, "2026-12-26")).toEqual([["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]]);
    expect(weeksBack(today, "2026-12-20")).toHaveLength(1);
  });
  it("goes as far back as it has to, each weekday in its own column", () => {
    const weeks = weeksBack(today, "2026-12-05");
    expect(weeks.map((w) => [w[0], w[6]])).toEqual([
      ["2026-11-29", "2026-12-05"],
      ["2026-12-06", "2026-12-12"],
      ["2026-12-13", "2026-12-19"],
      ["2026-12-20", "2026-12-26"],
    ]);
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
