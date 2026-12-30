import { describe, expect, it } from "vitest";

import {
  bounds, findOverlaps, hourRange, layoutDay, layoutLanes, plannedFrom, timesOn, toHhmm, type HourItem,
} from "@/lib/domain/day-hours";

const at = (key: string, start: string, end = "", quiet = false): HourItem<string> => ({ key, data: key, start, end, quiet });
/** "gym", "gym!" = overlaps, "gym*" = now, "now 615", "free 660-720", "free 1200-". */
const read = (items: HourItem<string>[], now: number | null, free = true) =>
  layoutDay(items, { now, free }).map((p) =>
    p.kind === "item"
      ? `${p.item.key}${p.overlaps ? "!" : ""}${p.now ? "*" : ""}`
      : p.kind === "now" ? `now ${p.at}` : `free ${p.from}-${p.to ?? ""}`
  );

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

describe("a day in order", () => {
  const day = [at("standup", "10:00", "10:30"), at("gym", "07:00", "08:00"), at("dinner", "18:00", "19:00")];
  it("shows the gaps on a day to come, but not before the first thing", () => {
    expect(read(day, null)).toEqual(["gym", "free 480-600", "standup", "free 630-1080", "dinner", "free 1140-"]);
  });
  it("counts today's gaps from now", () => {
    expect(read(day, 9 * 60)).toEqual(["gym", "now 540", "free 540-600", "standup", "free 630-1080", "dinner", "free 1140-"]);
    expect(read(day, 60)).toEqual(["now 60", "free 360-420", "gym", "free 480-600", "standup", "free 630-1080", "dinner", "free 1140-"]);
    expect(read(day, 20 * 60).slice(-2)).toEqual(["now 1200", "free 1200-"]);
  });
  it("marks what's on now instead of drawing a line", () => {
    expect(read(day, 10 * 60 + 5)).toEqual(["gym", "standup*", "free 630-1080", "dinner", "free 1140-"]);
  });
  it("leaves out short gaps, and all of them when asked", () => {
    expect(read([at("a", "07:00", "08:00"), at("b", "08:15", "09:00")], null)).toEqual(["a", "b", "free 540-"]);
    expect(read([at("a", "04:00", "05:00"), at("b", "06:30")], null)).toEqual(["a", "b", "free 420-"]);
    expect(read(day, 21 * 60 + 30).slice(-2)).toEqual(["dinner", "now 1290"]);
    expect(read(day, null, false)).toEqual(["gym", "standup", "dinner"]);
    expect(read([at("late", "23:00", "23:45")], null)).toEqual(["late"]);
    expect(read([], 600)).toEqual([]);
  });
  it("flags what overlaps, but not with something finished", () => {
    expect(read([at("a", "07:00", "09:00"), at("b", "08:00", "08:30"), at("c", "08:45", "10:00")], null, false))
      .toEqual(["a", "b!", "c!"]);
    expect(read([at("a", "07:00", "09:00", true), at("b", "08:00")], null, false)).toEqual(["a", "b"]);
  });
  it("keeps things before 6 AM", () => {
    expect(read([at("run", "04:30", "05:30")], null, false)).toEqual(["run"]);
  });
});

describe("a week", () => {
  it("gives overlapping things their own lanes, per group", () => {
    const got = layoutLanes([at("a", "07:00", "09:00"), at("b", "08:00", "08:30"), at("c", "08:30", "10:00"), at("d", "12:00")]);
    expect(got.map((g) => [g.item.key, g.lane, g.lanes])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
  });
  it("trims the hours to what's used", () => {
    expect(hourRange([])).toEqual([8, 20]);
    expect(hourRange([at("a", "05:15"), at("b", "20:30", "21:10")])).toEqual([5, 22]);
    expect(hourRange([at("a", "21:00", "22:00")])).toEqual([16, 24]);
  });
  it("lists every overlapping pair", () => {
    const got = findOverlaps([at("a", "07:00", "09:00"), at("b", "08:00"), at("c", "08:15"), at("d", "09:00")]);
    expect(got.map((p) => p.a.key + p.b.key)).toEqual(["ab", "ac", "bc"]);
  });
});
