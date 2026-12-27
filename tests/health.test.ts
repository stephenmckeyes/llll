import { describe, expect, it } from "vitest";

import { healthStatus, lastWeek, minutesAsleep, regularNights, type HealthLog } from "@/lib/domain/health";

const today = "2026-03-02";
const week = lastWeek(today);
const night = (day: string, asleep: string, awake: string): HealthLog => ({ day, asleep, awake, servings: null });
const ate = (day: string, servings: number): HealthLog => ({ day, asleep: null, awake: null, servings });

describe("health status", () => {
  it("covers the 7 days ending today, over a month end", () => {
    expect(week).toEqual(["2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", today]);
  });
  it("measures a night before or after midnight", () => {
    expect(minutesAsleep({ asleep: "22:30", awake: "06:00" })).toBe(450);
    expect(minutesAsleep({ asleep: "00:15", awake: "07:15" })).toBe(420);
    expect(minutesAsleep({ asleep: "07:00", awake: "07:00" })).toBeNull();
  });
  it("counts bedtimes inside one hour across midnight", () => {
    expect(regularNights(["23:40", "00:20", "00:40", "22:00"])).toBe(3);
    expect(regularNights([])).toBe(0);
  });
  it("leaves days with nothing logged out instead of failing them", () => {
    expect(healthStatus("sleep", [], today)).toBeNull();
    const s = healthStatus("sleep", [night(week[0], "23:00", "06:30"), night(week[6], "23:30", "05:30")], today)!;
    expect(s.headline).toBe("7+ hours on 1 of 2 nights logged");
    expect(s.days.map((d) => d.met)).toEqual([true, null, null, null, null, null, false]);
    expect(s.next).toMatch(/earlier/);
    expect(healthStatus("sleep", [night("2026-02-23", "23:00", "06:30")], today)).toBeNull();
    expect(healthStatus("nutrition", [night(today, "23:00", "06:30")], today)).toBeNull();
  });
  it("asks for regular bedtimes only once the hours are there", () => {
    const beds = ["21:00", "23:00", "01:00", "22:00", "02:30"];
    const s = healthStatus("sleep", beds.map((b, i) => night(week[i], b, "11:00")), today)!;
    expect(s.next).toMatch(/same hour/);
  });
  it("suggests one more serving, up to five", () => {
    expect(healthStatus("nutrition", [ate(week[5], 2), ate(week[6], 3)], today)).toMatchObject({
      headline: "5+ servings on 0 of 2 days logged", next: "3 servings a day.",
    });
    const full = healthStatus("nutrition", week.map((d) => ate(d, 6)), today)!;
    expect(full.headline).toBe("5+ servings on 7 of 7 days");
    expect(full.next).toBeNull();
  });
});
