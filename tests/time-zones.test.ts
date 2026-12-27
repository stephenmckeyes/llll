import { describe, expect, it } from "vitest";

import { isTimeZone, moveClock, moveSchedule } from "@/lib/domain/time-zones";

const AK = "America/Anchorage";
const NY = "America/New_York";

describe("time zones", () => {
  it("moves a clock time, and the day when it crosses midnight", () => {
    expect(moveClock("2027-01-05", "09:00", AK, NY)).toEqual({ date: "2027-01-05", time: "13:00" });
    expect(moveClock("2027-01-05", "21:30", AK, NY)).toEqual({ date: "2027-01-06", time: "01:30" });
    expect(moveClock("2027-01-01", "02:00", NY, AK)).toEqual({ date: "2026-12-31", time: "22:00" });
    expect(moveClock("2027-01-05", "09:00", AK, "Asia/Kolkata")).toEqual({ date: "2027-01-05", time: "23:30" });
  });
  it("follows clock changes that don't happen everywhere at once", () => {
    expect(moveClock("2027-03-13", "12:00", NY, "Europe/London").time).toBe("17:00");
    expect(moveClock("2027-03-14", "12:00", NY, "Europe/London").time).toBe("16:00");
    expect(moveClock("2027-03-14", "03:30", NY, "UTC")).toEqual({ date: "2027-03-14", time: "07:30" });
  });
  it("moves weekdays and dates together", () => {
    const s = { rhythm: { type: "weekdays" as const, days: ["mon" as const, "sun" as const] }, startDate: "2027-01-04", endDate: "2027-02-28", scheduledTimes: ["22:00"], scheduledEndTimes: ["23:00"] };
    expect(moveSchedule(s, AK, NY, "2026-12-27")).toEqual({
      rhythm: { type: "weekdays", days: ["tue", "mon"] }, startDate: "2027-01-05", endDate: "2027-03-01", scheduledTimes: ["02:00"], scheduledEndTimes: ["03:00"],
    });
    expect(moveSchedule(moveSchedule(s, AK, NY, "2026-12-27"), NY, AK, "2026-12-27")).toEqual(s);
  });
  it("leaves it alone without two known zones", () => {
    const s = { rhythm: { type: "single" as const }, startDate: "2027-01-04", endDate: null, scheduledTimes: ["22:00"], scheduledEndTimes: [] };
    for (const [a, b] of [[null, NY], [AK, null], ["Mars/Base", NY], [AK, AK]]) expect(moveSchedule(s, a, b, "2026-12-27")).toBe(s);
    expect(isTimeZone("Mars/Base")).toBe(false);
  });
});
