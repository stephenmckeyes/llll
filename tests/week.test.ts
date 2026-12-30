import { expect, test } from "vitest";

import { weekOf } from "@/lib/domain/week";

test("a week runs Monday to Sunday, across months and years", () => {
  expect(weekOf("2026-12-27")).toEqual(["2026-12-21", "2026-12-27"]);
  expect(weekOf("2026-12-28")).toEqual(["2026-12-28", "2027-01-03"]);
});
