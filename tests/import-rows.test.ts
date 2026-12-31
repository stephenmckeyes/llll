import { describe, expect, it } from "vitest";

import { datesToAdd } from "@/lib/domain/backfill";
import type { ImportEvent } from "@/lib/domain/ics-import";
import { daysFor, importRows } from "@/lib/domain/import-rows";

const base: ImportEvent = {
  uid: "a", name: "Class", notes: null, rhythm: { type: "single" }, start: "2027-01-04", end: "2027-01-04", time: "09:00", endTime: "10:00", skip: [],
};

describe("saving events from another calendar", () => {
  it("fills one day, or every day of a trip", () => {
    expect(daysFor(base)).toEqual(["2027-01-04"]);
    expect(daysFor({ ...base, end: "2027-01-06" })).toEqual(["2027-01-04", "2027-01-05", "2027-01-06"]);
    expect(daysFor({ ...base, end: "2040-01-01" })).toHaveLength(367);
  });
  it("leaves out the days it doesn't happen, and topping up doesn't bring them back", () => {
    const e: ImportEvent = { ...base, rhythm: { type: "weekdays", days: ["mon"] }, end: null, skip: ["2027-01-11", "2027-05-03"] };
    const days = daysFor(e);
    expect(days).not.toContain("2027-01-11");
    expect(days).not.toContain("2027-05-03");
    expect(days.at(-1)).toBe("2027-05-10");
    expect(datesToAdd({ rhythm: e.rhythm, start_date: e.start, end_date: null }, days.at(-1)!, "2027-01-04", "2027-05-24")).toEqual(["2027-05-17", "2027-05-24"]);
  });
  it("handles every other week with a skip near the end", () => {
    const e: ImportEvent = { ...base, rhythm: { type: "interval", days: 14 }, end: "2027-03-01", skip: ["2027-02-15"] };
    expect(daysFor(e)).toEqual(["2027-01-04", "2027-01-18", "2027-02-01", "2027-03-01"]);
  });
  it("ties days to their activity, and only what's already over is completed", () => {
    let n = 0;
    const { activities, instances } = importRows([base, { ...base, uid: "b", time: null, endTime: null }], "me", () => `id${++n}`, "2027-01-04");
    expect(activities.map((a) => [a.id, a.import_uid, a.scheduled_times, a.scheduled_end_times])).toEqual([
      ["id1", "a", ["09:00"], ["10:00"]],
      ["id2", "b", [], []],
    ]);
    expect(activities[0]).not.toHaveProperty("completion_mode");
    expect(instances.map((i) => [i.activity_id, i.status])).toEqual([["id1", "pending"], ["id2", "pending"]]);
    const trip = importRows([{ ...base, end: "2027-01-06" }], "me", () => "t", "2027-01-06");
    expect(trip.instances.map((i) => i.status)).toEqual(["completed", "completed", "pending"]);
  });
});
