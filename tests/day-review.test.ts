import { describe, expect, it } from "vitest";

import { gladLine, placeToSave, tallyGlad } from "@/lib/domain/day-review";

describe("tallyGlad", () => {
  it("counts answers per activity and skips the unanswered", () => {
    const t = tallyGlad([
      { activity_id: "run", glad: true },
      { activity_id: "run", glad: false },
      { activity_id: "run", glad: null },
      { activity_id: "read", glad: true },
    ]);
    expect(t).toEqual({ run: [1, 2], read: [1, 1] });
  });
  it("says nothing after one answer", () => {
    expect(gladLine([1, 1])).toBeNull();
    expect(gladLine(undefined)).toBeNull();
    expect(gladLine([5, 6])).toBe("Worth it 5 of 6 times");
  });
});

describe("placeToSave", () => {
  it("makes the first place the activity's own", () => {
    expect(placeToSave(" Gym ", { place: null, repeats: true })).toEqual({ activity: "Gym", day: null });
  });
  it("changes a one-off itself", () => {
    expect(placeToSave("Library", { place: "Gym", repeats: false })).toEqual({ activity: "Library", day: null });
    expect(placeToSave("", { place: "Gym", repeats: false })).toEqual({ activity: null, day: null });
  });
  it("keeps a different place for a repeating one to that day", () => {
    expect(placeToSave("Park", { place: "Gym", repeats: true })).toEqual({ day: "Park" });
    expect(placeToSave("", { place: "Gym", repeats: true })).toEqual({ day: "" });
    expect(placeToSave("Gym", { place: "Gym", repeats: true })).toEqual({ day: null });
  });
});
