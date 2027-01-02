import { describe, expect, it } from "vitest";

import { clockGap, lastDays, minutesBetween, withPairs } from "@/lib/domain/health";
import { minutesAsleep, sleepActivities, sleepStatus, type SleepLog } from "@/lib/domain/sleep";

const today = "2026-03-02"; // a Monday
const days = lastDays(today, 14);
const night = (day: string, bed: string | null, asleep: string, awake: string, fall: number | null = null): SleepLog => ({
  day, bed, asleep, awake, fall_asleep_min: fall,
});
const target = { bed: "22:30", wake: "06:30" };
const fact = (s: ReturnType<typeof sleepStatus>, key: string) => s!.facts.find((f) => f.key === key);

describe("clock times", () => {
  it("cross midnight", () => {
    expect(minutesBetween("23:30", "00:15")).toBe(45);
    expect(clockGap("00:10", "23:50")).toBe(20);
    expect(minutesAsleep({ asleep: "22:30", awake: "06:00" })).toBe(450);
    expect(minutesAsleep({ asleep: "07:00", awake: "07:00" })).toBeNull();
  });
  it("covers the days ending today, over a month end", () => {
    expect(days[0]).toBe("2026-02-17");
    expect(days.at(-1)).toBe(today);
  });
});

describe("nights on target", () => {
  it("needs bed and wake both within 30 minutes, and skips empty nights", () => {
    const s = sleepStatus(
      [
        night(days[0], "22:55", "23:10", "06:45"),
        night(days[1], "22:00", "22:15", "07:00"),
        night(days[2], "23:05", "23:20", "06:30"), // bed 35 minutes late
        night(days[13], "22:30", "22:45", "07:10"), // up 40 minutes late
      ],
      target,
      today
    )!;
    expect([s.nights, s.onTarget]).toEqual([4, 2]);
    expect(s.days.filter((d) => d.met !== null).map((d) => d.met)).toEqual([true, true, false, false]);
    expect(fact(s, "bed")).toMatchObject({ text: "In bed on time 3 of 4 nights", ok: false });
  });
  it("works before a target is set, and for nights logged without a bedtime", () => {
    expect(sleepStatus([], target, today)).toBeNull();
    const s = sleepStatus([night(today, null, "23:00", "05:30")], null, today)!;
    expect(s.onTarget).toBeNull();
    expect(s.facts.map((f) => f.key)).toEqual(["enough"]);
    expect(s.facts[0]).toMatchObject({ text: "6 h 30 min asleep a night; adults need 7 or more", ok: false });
  });
  it("says so when weekends run late, only when there's enough to compare", () => {
    const late = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
    const logs = days.map((d) => (late(d) ? night(d, "00:30", "00:45", "08:30") : night(d, "22:30", "22:45", "06:30")));
    expect(fact(sleepStatus(logs, target, today), "weekend")?.text).toBe("Bed 2 h later on weekends");
    expect(fact(sleepStatus(logs.slice(0, 4), target, today), "weekend")).toBeUndefined();
  });
  it("treats falling asleep very fast as a warning, not a win", () => {
    const with_ = (m: number) =>
      fact(sleepStatus(days.slice(0, 3).map((d) => night(d, "22:30", "22:45", "06:30", m)), target, today), "fall");
    expect(with_(5)?.ok).toBe(false);
    expect(with_(15)?.ok).toBe(true);
    expect(with_(60)?.text).toBe("45+ minutes to fall asleep; 10–20 is usual");
  });
  it("times the activities from the target", () => {
    expect(withPairs(sleepActivities({ bed: "00:15", wake: "08:00" })).map((a) => `${a.kind} ${a.time}`)).toEqual(["night 08:00", "phone 00:15", "same_wake 08:00", "log_sleep 08:00", "lights 23:15", "wind_down 23:45"]);
  });
});
