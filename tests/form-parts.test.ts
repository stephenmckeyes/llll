import { expect, test } from "vitest";

import { parseFormParts, partsInUse } from "@/lib/domain/form-parts";

const plain = {
  notes: null,
  default_skill_tags: [],
  track_on_grid: false,
};

test("a plain activity opens the short form", () => {
  expect(partsInUse(plain)).toEqual([]);
  expect(partsInUse({ ...plain, notes: " " })).toEqual([]);
});

test("anything set stays in view when editing", () => {
  expect(partsInUse({ ...plain, notes: "Bring water" })).toEqual(["notes"]);
  expect(
    partsInUse({
      ...plain,
      place: "Gym",
      track_on_grid: true,
      entry_kind: "form",
    })
  ).toEqual(["place", "streaks", "entry"]);
});

test("stored choices are cleaned", () => {
  expect(parseFormParts(["preview", "notes", "nope"])).toEqual(["notes", "preview"]);
  // Parts the form no longer has.
  expect(parseFormParts(["rhythms", "pinned", "missed", "completion"])).toEqual([]);
  expect(parseFormParts(null)).toEqual([]);
});
