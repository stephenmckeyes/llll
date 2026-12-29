import { describe, expect, it } from "vitest";

import { abilityStanding } from "@/lib/domain/abilities";
import { cardioToDraft, draftToCardio, formatCardio, M_PER_MI } from "@/lib/domain/cardio";
import { SKILLS, fitnessFrom, biggestDay, heldBackByPace, levelMeaning, outlook, standing, type LevelResult } from "@/lib/domain/levels";
import { GRADES, gradeForLevel, gradeLevel, rideLevel, skiLevel, skiTimeForLevel, swimLevel, swimTimeForLevel } from "@/lib/domain/sports";

const today = "2026-12-28";
const r = (p: Partial<LevelResult>): LevelResult => ({
  id: "a", kind: "bike", date: "2026-12-01", distanceM: 40000, timeSec: null, climbM: null, packKg: null,
  grade: null, source: "manual", estimated: false, label: null, adventureId: null, ...p,
});
const clock = (s: string) => s.split(":").reduce((t, x) => t * 60 + Number(x), 0);

// Every number below is from docs/SKILL-BASELINES.md.
describe("cycling", () => {
  const ride = (mi: number, ft: number, h: number | null = null) =>
    rideLevel({ distanceM: mi * M_PER_MI, climbM: ft * 0.3048, timeSec: h === null ? null : h * 3600 })!;
  it("matches the table", () => {
    expect(ride(3.1, 0)).toBeCloseTo(1, 0);
    expect(ride(20, 900)).toBeCloseTo(25, 0);
    expect(ride(62, 3300)).toBeCloseTo(50, 0);
    expect(Math.abs(ride(12.8, 0) - 19)).toBeLessThan(1);
    expect(ride(100, 5000)).toBeCloseTo(65, 0);
  });
  it("lets a slow pace hold a level back but never push it up", () => {
    expect(ride(62, 3300, 3.5)).toBe(ride(62, 3300));
    expect(ride(62, 3300, 10)).toBeLessThan(ride(62, 3300) - 5);
    const held = heldBackByPace({ distanceM: 62 * M_PER_MI, climbM: 1006, packKg: null, timeSec: 36000 }, "cycling")!;
    expect(ride(62, 3300, held.underSec / 3600)).toBeCloseTo(ride(62, 3300), 0);
    expect(rideLevel({ distanceM: 40000, climbM: 0, timeSec: 1800 })).toBeNull();
  });
});

describe("swimming", () => {
  it("matches the table at every distance", () => {
    const table: Array<[number, string, string, string]> = [
      [1, "3:13", "15:17", "1:00:28"], [25, "1:46", "8:22", "33:06"], [50, "1:12", "5:41", "22:30"],
      [75, "0:59", "4:39", "18:24"], [99, "0:50", "3:57", "15:39"],
    ];
    for (const [level, ...times] of table)
      [100, 400, 1500].forEach((m, i) => expect(Math.abs(swimLevel(m, clock(times[i]))! - level), `${level} ${m}`).toBeLessThan(1));
    expect(Math.abs(swimLevel(1500, 1800)! - 30)).toBeLessThan(1);
  });
  it("takes 100 yards, and nothing shorter or impossible", () => {
    expect(swimLevel(91.4, 80)).not.toBeNull();
    expect(swimLevel(50, 40)).toBeNull();
    expect(swimLevel(100, 41)).toBeNull();
    expect(swimLevel(400, null)).toBeNull();
    expect(swimLevel(400, swimTimeForLevel(400, 40))).toBeCloseTo(40, 5);
  });
});

describe("cross-country skiing", () => {
  it("matches the table and needs 5 km", () => {
    for (const [level, t] of [[1, "11:54:00"], [25, "5:16:00"], [50, "3:20:00"], [75, "2:38:00"], [99, "2:12:00"]] as const)
      expect(Math.abs(skiLevel(50000, clock(t))! - level), t).toBeLessThan(1);
    expect(skiLevel(10000, skiTimeForLevel(10000, 60))).toBeCloseTo(60, 5);
    expect(skiLevel(4000, 1200)).toBeNull();
  });
});

describe("climbing", () => {
  it("goes up with every grade and matches the table", () => {
    expect(["5.4", "5.9", "5.11a", "5.12d", "5.14c"].map((g) => Math.round(gradeLevel(g)!))).toEqual([1, 25, 50, 75, 99]);
    GRADES.slice(1, 25).forEach((g, i) => expect(gradeLevel(g)!, g).toBeGreaterThan(gradeLevel(GRADES[i])!));
    expect(gradeLevel("V5")).toBeNull();
    expect(gradeForLevel(25)).toBe("5.9");
    expect(gradeForLevel(26)).toBe("5.10a");
    expect(gradeForLevel(99)).toBe("5.14c");
  });
  it("a gym climb is only an estimate", () => {
    const climb = r({ kind: "climb", distanceM: 0, grade: "5.10a" });
    expect(standing([climb], "climbing", today)).toMatchObject({ level: 30, state: "proven" });
    expect(standing([{ ...climb, estimated: true }], "climbing", today)?.state).toBe("estimated");
  });
});

describe("the sports next to running and hiking", () => {
  it("say what every level takes, and really reach it", () => {
    for (const s of SKILLS) for (const u of ["mi", "km"] as const) for (const l of [1, 30, 50, 99]) expect(levelMeaning(s.key, l, u)).toBeTruthy();
    expect(levelMeaning("swimming", 50, "km")).toMatch(/^400 m in 5:4/);
    expect(levelMeaning("climbing", 30, "mi")).toBe("5.10a, clean");
  });
  it("never count toward running or hiking", () => {
    const all = [r({}), r({ kind: "swim", distanceM: 1500, timeSec: 1500 }), r({ kind: "ski", distanceM: 20000, timeSec: 5000 }), r({ kind: "climb", distanceM: 0, grade: "5.9" })];
    for (const k of ["hiking", "sprint", "middle", "distance", "ultra"] as const) expect(standing(all, k, today)).toBeNull();
    expect(biggestDay(all, today)).toBeNull();
  });
  it("raise endurance only as a careful floor", () => {
    const s = abilityStanding([r({ kind: "swim", distanceM: 1500, timeSec: 1800 })], "aerobic", today)!;
    expect(s.state).toBe("at_least");
    expect(s.level).toBeGreaterThan(5);
    expect(s.level).toBeLessThan(30);
    // A record-pace 1,500 m swim must not read as an impossible run.
    expect(abilityStanding([r({ kind: "swim", distanceM: 1500, timeSec: 880 })], "aerobic", today)!.level).toBeGreaterThan(60);
    expect(abilityStanding([r({})], "aerobic", today)).toBeNull();
    expect(abilityStanding([r({ timeSec: 5400 })], "power", today)).toBeNull();
  });
  it("a swim shows some anaerobic endurance, never power", () => {
    const s = abilityStanding([r({ kind: "swim", distanceM: 100, timeSec: 70 })], "anaerobic", today)!;
    expect(s.state).toBe("at_least");
    expect(s.level).toBeGreaterThan(30);
    expect(s.level).toBeLessThan(55);
    // A slow swim says nothing, rather than "weak".
    expect(abilityStanding([r({ kind: "swim", distanceM: 100, timeSec: 150 })], "anaerobic", today)).toBeNull();
    // A lake swim is an outing, not a timed result.
    expect(abilityStanding([r({ kind: "swim", distanceM: 1500, timeSec: 1500, source: "adventure" })], "aerobic", today)).toBeNull();
    expect(abilityStanding([r({ kind: "swim", distanceM: 100, timeSec: 60 })], "power", today)).toBeNull();
  });
  it("compare rides with rides, and need a grade to judge a climb", () => {
    const fit = fitnessFrom([r({ distanceM: 60000, climbM: 500, timeSec: 10800 })], today);
    const adv = { category: "bike", distanceKm: 50, elevationGainM: 300, estDurationMinutes: 180 };
    expect(outlook(adv, fit)).toMatchObject({ kind: "bike", verdict: "ready" });
    expect(outlook({ ...adv, category: "hike" }, fit)!.verdict).toBeNull();
    expect(outlook({ ...adv, category: "climb" }, fit)).toBeNull();
  });
});

describe("pool distances", () => {
  it("are typed in yards or metres and come back the same", () => {
    const c = draftToCardio({ dist: "500", h: "", m: "7", s: "30", climb: "", pack: "" }, "mi", "lb", "swim");
    expect(c.distanceM).toBeCloseTo(457.2, 1);
    expect(cardioToDraft(c, "mi", "lb", "swim").dist).toBe("500");
    expect(formatCardio(c, "mi", "lb", "swim")).toBe("500 yd · 7:30 · 1:30/100 yd");
    expect(formatCardio({ ...c, distanceM: 1500, timeSec: 1800 }, "km", "kg", "swim")).toBe("1,500 m · 30:00 · 2:00/100 m");
    expect(formatCardio({ ...c, distanceM: 40000, timeSec: 5400 }, "km", "kg", "bike")).toBe("40 km · 1:30:00 · 26.7 km/h");
  });
});
