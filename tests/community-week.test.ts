import { describe, expect, it } from "vitest";
import { togetherThisWeek } from "@/lib/domain/community";
const i = (instanceId: string, scheduledFor: string, status = "pending") => ({ instanceId, scheduledFor, status });
describe("togetherThisWeek", () => {
  it("counts Monday to today, shared once and per-member by member", () => {
    const rows = [i("a", "2026-12-20", "completed"), i("b", "2026-12-21", "completed"), i("c", "2026-12-24"), i("d", "2026-12-25", "completed"), i("e", "2026-12-22")];
    expect(togetherThisWeek(rows, { e: { marked: 3, total: 4 } }, "2026-12-24")).toEqual({ done: 4, planned: 6 });
  });
  it("treats Sunday as the end of the week", () => {
    expect(togetherThisWeek([i("a", "2026-12-21", "completed")], {}, "2026-12-27")).toEqual({ done: 1, planned: 1 });
  });
});
