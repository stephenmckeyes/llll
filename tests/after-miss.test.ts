import { expect, test } from "vitest";

import { afterMiss } from "@/lib/domain/after-miss";

const once = { rhythm: { type: "single" as const }, start_date: "2027-01-04", end_date: null };
const mondays = { rhythm: { type: "weekdays" as const, days: ["mon" as const] }, start_date: "2027-01-04", end_date: null };

test("a one-time activity moves to tomorrow", () => {
  expect(afterMiss(once, "2027-01-04", "2027-01-04")).toEqual({ move: "2027-01-05" });
  expect(afterMiss({ ...once, end_date: "2027-01-04" }, "2027-01-04", "2027-01-04")).toEqual({ move: "2027-01-05" });
});

test("one from days ago lands today, not on another day that's already past", () => {
  expect(afterMiss(once, "2027-01-04", "2027-01-09")).toEqual({ move: "2027-01-09" });
  expect(afterMiss(mondays, "2027-01-04", "2027-01-09")).toEqual({ makeUp: "2027-01-09" });
});

test("a repeating one keeps its rhythm and gets one more tomorrow", () => {
  expect(afterMiss(mondays, "2027-01-04", "2027-01-04")).toEqual({ makeUp: "2027-01-05" });
  expect(afterMiss({ ...mondays, rhythm: { type: "interval", days: 3 } }, "2027-01-31", "2027-01-31")).toEqual({
    makeUp: "2027-02-01",
  });
});

test("nothing is added when tomorrow already has it, or a trip can't move", () => {
  expect(afterMiss({ ...mondays, rhythm: { type: "daily" } }, "2027-01-04", "2027-01-04")).toBeNull();
  expect(
    afterMiss({ ...mondays, rhythm: { type: "frequency", count: 3, perCount: 1, perUnit: "weeks" } }, "2027-01-04", "2027-01-04")
  ).toBeNull();
  expect(afterMiss({ ...once, end_date: "2027-01-06" }, "2027-01-04", "2027-01-04")).toBeNull();
});
