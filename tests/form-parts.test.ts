import { expect, test } from "vitest";

import { parseFormParts, partsInUse } from "@/lib/domain/form-parts";

const plain = {
  notes: null,
  default_skill_tags: [],
  rhythm: { type: "single" },
  track_on_grid: false,
  rollover_missed_days: true,
  rollover_change_rhythm: false,
};

test("a plain activity opens the short form", () => {
  expect(partsInUse(plain)).toEqual([]);
  expect(partsInUse({ ...plain, rhythm: { type: "daily" }, completion_mode: "mark", notes: " " })).toEqual([]);
  // Daily at three times is stored this way, and Daily is on the short form.
  expect(partsInUse({ ...plain, rhythm: { type: "frequency", perCount: 1, perUnit: "days" } })).toEqual([]);
  expect(partsInUse({ ...plain, rhythm: { type: "frequency", period: "day" } })).toEqual([]);
});

test("anything set stays in view when editing", () => {
  expect(partsInUse({ ...plain, rhythm: { type: "interval" }, notes: "Bring water" })).toEqual(["notes", "rhythms"]);
  expect(partsInUse({ ...plain, rhythm: { type: "frequency", perCount: 1, perUnit: "weeks" } })).toEqual(["rhythms"]);
  expect(
    partsInUse({
      ...plain,
      place: "Gym",
      is_priority: true,
      track_on_grid: true,
      pinned: true,
      rollover_missed_days: false,
      completion_mode: "auto",
      entry_kind: "form",
    })
  ).toEqual(["place", "priority", "streaks", "pinned", "missed", "completion", "entry"]);
});

test("stored choices are cleaned", () => {
  expect(parseFormParts(["preview", "notes", "nope"])).toEqual(["notes", "preview"]);
  expect(parseFormParts(null)).toEqual([]);
});
