import { expect, test } from "vitest";

import { inGoalPeriod, weekOf } from "@/lib/domain/goal-progress";

test("a week runs Monday to Sunday, across months and years", () => {
  expect(weekOf("2026-12-27")).toEqual(["2026-12-21", "2026-12-27"]);
  expect(weekOf("2026-12-28")).toEqual(["2026-12-28", "2027-01-03"]);
});

test("finishing an old day doesn't move this week's goal", () => {
  expect(inGoalPeriod("2026-12-21", "week", "2026-12-27")).toBe(true);
  expect(inGoalPeriod("2026-12-20", "week", "2026-12-27")).toBe(false);
  expect(inGoalPeriod("2026-12-01", "month", "2026-12-27")).toBe(true);
  expect(inGoalPeriod("2026-11-30", "month", "2026-12-27")).toBe(false);
  expect(inGoalPeriod("2025-01-01", "total", "2026-12-27")).toBe(true);
});
