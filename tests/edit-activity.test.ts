import { describe, expect, test } from "vitest";

import { endToShow, movedEnd, readActivityForm, readRhythm, sameValue } from "@/lib/domain/activity-form-data";
import { datesToAdd } from "@/lib/domain/backfill";
import { canSplitDay, oneDayChange, oneDayInitial, sameBeat, type DayRow, type Series } from "@/lib/domain/edit-one-day";

const series: Series = {
  name: "Run",
  notes: "Easy pace",
  place: null,
  scheduled_times: ["07:00"],
  scheduled_end_times: ["08:00"],
  // Older rows keep reminders in this shape.
  reminders: [{ amount: 10, unit: "minutes" }],
  entry_kind: "form",
  entry_schema: { fields: [{ id: "a", label: "Miles", type: "number" }] },
};
const day: DayRow = {
  scheduled_for: "2027-01-06",
  name: null,
  notes: null,
  place: null,
  planned_on: null,
  planned_time: null,
  planned_end_time: null,
};

describe("the end date of a one-time activity", () => {
  test("is blank when it's just the day it starts", () => {
    expect(endToShow({ type: "single" }, "2027-01-06", "2027-01-06")).toBe("");
    expect(endToShow({ type: "single" }, "2027-01-06", null)).toBe("");
    expect(endToShow({ type: "single" }, "2027-01-06", "2027-01-08")).toBe("2027-01-08");
    // One day of a daily thing really does end that day.
    expect(endToShow({ type: "daily" }, "2027-01-06", "2027-01-06")).toBe("2027-01-06");
  });
  test("moves along with the first day", () => {
    expect(movedEnd("2027-01-06", "2027-01-08", "2027-01-30")).toBe("2027-02-01");
    expect(movedEnd("2027-01-06", "2027-01-08", "2027-01-02")).toBe("2027-01-04");
    expect(movedEnd("2027-03-10", "2027-03-15", "2027-03-12")).toBe("2027-03-17");
  });
  test("never turns one day into several", () => {
    expect(movedEnd("2027-01-06", "", "2027-01-02")).toBe("");
    expect(movedEnd("2027-01-06", "2027-01-06", "2027-01-02")).toBe("");
  });
  test("stays while the first day is being picked again, unless it's before it", () => {
    expect(movedEnd("2027-01-06", "2027-01-08", "")).toBe("2027-01-08");
    expect(movedEnd("", "2027-01-08", "2027-01-07")).toBe("2027-01-08");
    expect(movedEnd("", "2027-01-08", "2027-01-09")).toBe("");
  });
});

/** What the form sends when it opens on that day, with some fields changed. */
function form(changes: Record<string, string | string[] | null> = {}) {
  const fd = new FormData();
  const base: Record<string, string | string[] | null> = {
    name: "Run",
    notes: "Easy pace",
    place: "",
    rhythmType: "single",
    scheduledTime: ["07:00"],
    scheduledEndTime: ["08:00"],
    reminderDays: ["0"],
    reminderHours: ["0"],
    reminderMinutes: ["10"],
    ...changes,
  };
  for (const [k, v] of Object.entries(base)) for (const x of v === null ? [] : [v].flat()) fd.append(k, x);
  const res = readActivityForm(fd);
  if ("error" in res) throw new Error(res.error);
  return res.columns;
}
const change = (c?: Parameters<typeof form>[0], row = day, date = "2027-01-06") =>
  oneDayChange(series, row, form(c), date);

describe("changing just one day", () => {
  test("saving without a change keeps nothing on the day", () => {
    expect(change()).toEqual({
      name: null,
      notes: null,
      place: null,
      planned_on: null,
      planned_time: null,
      planned_end_time: null,
    });
  });

  test("a name, place and time stay on the day", () => {
    expect(
      change({ name: "Long run", place: "River trail", scheduledTime: ["09:00"], scheduledEndTime: [""] })
    ).toEqual({
      name: "Long run",
      notes: null,
      place: "River trail",
      planned_on: "2027-01-06",
      planned_time: "09:00",
      planned_end_time: null,
    });
  });

  test("emptied notes hide the usual ones", () => {
    expect(change({ notes: "" })).toMatchObject({ notes: "" });
    const shown = oneDayInitial(series, { ...day, notes: "" });
    expect(shown.notes).toBe("");
  });

  test("a time set for the day moves along with the day", () => {
    const planned = { ...day, planned_on: "2027-01-06", planned_time: "09:00", planned_end_time: "10:00" };
    expect(oneDayInitial(series, planned)).toMatchObject({
      scheduled_times: ["09:00"],
      scheduled_end_times: ["10:00"],
      start_date: "2027-01-06",
    });
    expect(
      change({ scheduledTime: ["09:00"], scheduledEndTime: ["10:00"] }, planned, "2027-01-07")
    ).toMatchObject({ planned_on: "2027-01-07", planned_time: "09:00", planned_end_time: "10:00" });
  });

  test("anything a day can't hold makes it its own activity", () => {
    expect(change({ reminderMinutes: ["30"] })).toBe("own");
    expect(change({ reminderDays: null })).toBe("own");
    expect(change({ entryKind: "" })).toBe("own");
    expect(change({ scheduledTime: null, scheduledEndTime: null })).toBe("own");
    expect(change({ scheduledTime: ["07:00", "19:00"], scheduledEndTime: ["", ""] })).toBe("own");
  });

  test("targets and group activities can't be split", () => {
    expect(canSplitDay({ rhythm: { type: "daily" } })).toBe(true);
    expect(canSplitDay({ rhythm: { type: "daily" }, linked_community_activity_id: "x" })).toBe(false);
    expect(canSplitDay({ rhythm: { type: "frequency", count: 3, perCount: 1, perUnit: "weeks" } })).toBe(false);
  });
});

describe("reading the form", () => {
  test("a field the form didn't offer is left alone", () => {
    expect(form({ place: null })).not.toHaveProperty("place");
    expect(form()).not.toHaveProperty("entry_kind");
    expect(form({ place: "Gym" }).place).toBe("Gym");
  });

  test("ends stay with their start when a slot has no start", () => {
    const c = form({ scheduledTime: ["", "09:00", "12:00"], scheduledEndTime: ["08:00", "10:00", "x"] });
    expect(c.scheduled_times).toEqual(["09:00", "12:00"]);
    expect(c.scheduled_end_times).toEqual(["10:00", ""]);
  });

  test("a draft keeps what it can", () => {
    const fd = new FormData();
    fd.set("name", "Later");
    fd.set("entryKind", "form");
    fd.set("entrySchema", "{not json");
    expect(readActivityForm(fd)).toHaveProperty("error");
    expect(readActivityForm(fd, { draft: true })).toHaveProperty("columns.name", "Later");
    expect(readActivityForm(new FormData(), { draft: true })).toHaveProperty("error");
  });

  test("rhythms", () => {
    const fd = new FormData();
    fd.set("rhythmType", "daily");
    fd.append("scheduledTime", "08:00");
    expect(readRhythm(fd)).toEqual({ rhythm: { type: "daily" } });
    fd.append("scheduledTime", "20:00");
    expect(readRhythm(fd)).toMatchObject({ rhythm: { type: "frequency", count: 2, perUnit: "days" } });
    fd.set("rhythmType", "weekdays");
    expect(readRhythm(fd)).toHaveProperty("error");
  });
});

describe("changing the whole activity", () => {
  test("the days are only remade when they'd land differently", () => {
    expect(sameBeat({ type: "daily" }, { type: "frequency", count: 2, perCount: 1, perUnit: "days" })).toBe(true);
    expect(sameBeat({ type: "interval", days: 2 }, { type: "interval", days: 3 })).toBe(false);
    expect(
      sameBeat({ type: "frequency", count: 2, perCount: 1, perUnit: "weeks" }, { type: "frequency", count: 5, perCount: 1, perUnit: "weeks" })
    ).toBe(true);
    expect(sameValue({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 })).toBe(true);
  });

  test("remade days count from the start date, not from today", () => {
    expect(
      datesToAdd({ rhythm: { type: "interval", days: 3 }, start_date: "2026-12-29", end_date: null }, null, "2026-12-30", "2027-01-08")
    ).toEqual(["2027-01-01", "2027-01-04", "2027-01-07"]);
  });
});
