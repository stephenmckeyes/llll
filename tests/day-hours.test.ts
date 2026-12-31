import { describe, expect, it } from "vitest";

import {
  bounds, clashes, findOverlaps, freeGaps, gridHours, layoutLanes, plannedFrom, shortHours, timesOn, toHhmm, type HourItem,
} from "@/lib/domain/day-hours";

const at = (key: string, start: string, end = "", quiet = false): HourItem<string> => ({ key, data: key, start, end, quiet });

describe("times on a day", () => {
  const activity = { scheduled_times: ["07:00", "19:00"], scheduled_end_times: ["08:00"] };
  it("uses the planned time only on the day it was planned for", () => {
    const planned = { on: "2026-12-30", start: "09:15", end: "" };
    expect(timesOn({ planned, activity }, "2026-12-30")).toEqual([{ start: "09:15", end: "" }]);
    expect(timesOn({ planned, activity }, "2026-12-31")).toEqual([
      { start: "07:00", end: "08:00" }, { start: "19:00", end: "" },
    ]);
    expect(timesOn({ activity: { scheduled_times: null } }, "2026-12-30")).toEqual([]);
  });
  it("reads a row", () => {
    expect(plannedFrom({ planned_on: null, planned_time: null })).toBeNull();
    expect(plannedFrom({ planned_on: "2026-12-30", planned_time: "09:15", planned_end_time: null }))
      .toEqual({ on: "2026-12-30", start: "09:15", end: "" });
  });
  it("ends past midnight at the end of the day, and lasts half an hour with no end", () => {
    expect(bounds({ start: "22:00", end: "06:00" })).toEqual([1320, 1440]);
    expect(bounds({ start: "23:50", end: "" })).toEqual([1430, 1440]);
    expect(bounds({ start: "05:00", end: "" })).toEqual([300, 330]);
    expect(toHhmm(1440)).toBe("23:59");
    expect(toHhmm(545)).toBe("09:05");
  });
});

describe("the hour grid", () => {
  it("gives overlapping things their own lanes, per group", () => {
    const got = layoutLanes([at("a", "07:00", "09:00"), at("b", "08:00", "08:30"), at("c", "08:30", "10:00"), at("d", "12:00")]);
    expect(got.map((g) => [g.item.key, g.lane, g.lanes])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
  });
  it("gives short things in a row room of their own", () => {
    const lanes = (atLeast: number) =>
      layoutLanes([at("a", "07:00", "07:10"), at("b", "07:10", "07:20"), at("c", "07:30", "08:00")], atLeast).map((g) => [g.lane, g.lanes]);
    expect(lanes(0)).toEqual([[0, 1], [0, 1], [0, 1]]);
    expect(lanes(25)).toEqual([[0, 2], [1, 2], [0, 2]]);
  });
  it("draws 6 AM to 10 PM, and more when something is outside it", () => {
    expect(gridHours([])).toEqual([6, 22]);
    expect(gridHours([at("a", "09:00", "10:00")])).toEqual([6, 22]);
    expect(gridHours([at("a", "04:30"), at("b", "22:00", "23:10")])).toEqual([4, 24]);
    expect(gridHours([at("sleep", "21:00", "05:00")])).toEqual([6, 24]);
    expect(gridHours([], 5 * 60 + 20)).toEqual([5, 22]);
    expect(gridHours([], 23 * 60 + 59)).toEqual([6, 24]);
  });
  it("lists every overlapping pair", () => {
    const got = findOverlaps([at("a", "07:00", "09:00"), at("b", "08:00"), at("c", "08:15"), at("d", "09:00")]);
    expect(got.map((p) => p.a.key + p.b.key)).toEqual(["ab", "ac", "bc"]);
  });
});

describe("freeGaps", () => {
  const slot = (start: string, end = "") => ({ start, end });
  it("finds what's left between things, overlaps and all", () => {
    expect(freeGaps([slot("11:00", "17:00"), slot("09:00", "10:00"), slot("16:00", "18:00")], 360, 1320)).toEqual([
      [360, 540], [600, 660], [1080, 1320],
    ]);
  });
  it("is the whole stretch on an empty day, and starts from now", () => {
    expect(freeGaps([], 360, 1320)).toEqual([[360, 1320]]);
    expect(freeGaps([slot("09:00", "10:00")], 14 * 60 + 20, 1320)).toEqual([[860, 1320]]);
  });
  it("skips gaps too short to use, and things outside the stretch", () => {
    expect(freeGaps([slot("06:30", "21:30"), slot("23:00")], 360, 1320)).toEqual([]);
  });
  it("says a length to the half hour", () => {
    expect([60, 95, 210].map(shortHours)).toEqual(["1h", "1.5h", "3.5h"]);
  });
});

describe("two things at once", () => {
  it("finds the stretch they share, and how many", () => {
    expect(clashes([at("a", "09:00", "11:30"), at("b", "10:00", "10:45")])).toEqual([{ from: 600, to: 645, count: 2 }]);
    expect(clashes([at("a", "09:00", "12:00"), at("b", "09:30", "10:30"), at("c", "10:00", "11:00")])).toEqual([
      { from: 570, to: 660, count: 3 },
    ]);
  });
  it("keeps separate stretches apart, and one after another together", () => {
    expect(clashes([at("a", "09:00", "12:00"), at("b", "09:00", "09:30"), at("c", "10:00", "10:30")])).toEqual([
      { from: 540, to: 570, count: 2 },
      { from: 600, to: 630, count: 2 },
    ]);
    expect(clashes([at("a", "09:00", "12:00"), at("b", "09:00", "09:30"), at("c", "09:30", "10:00")])).toEqual([
      { from: 540, to: 600, count: 2 },
    ]);
  });
  it("leaves out what only touches, and what's done", () => {
    expect(clashes([at("a", "09:00", "10:00"), at("b", "10:00", "11:00")])).toEqual([]);
    expect(clashes([at("a", "09:00", "10:00"), at("b", "09:00", "10:00", true)])).toEqual([]);
    expect(clashes([at("a", "09:00"), at("b", "09:15")])).toEqual([{ from: 555, to: 570, count: 2 }]);
  });
});
