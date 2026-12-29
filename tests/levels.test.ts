// lib/domain/levels.ts: the published tables in docs/LEVELS.md, and the rules
// that keep levels honest (old results, slow days, packs, impossible times).

import { describe, expect, it } from "vitest";

import { BLANK_CARDIO, KG_PER_LB, M_PER_MI, cardioToDraft, draftToCardio, formatCardio } from "@/lib/domain/cardio";
import {
  effortKm,
  fitnessFrom,
  heldBackByPace,
  hikeLevel,
  levelMeaning,
  outlook,
  outlookChip,
  runLevel,
  runSkill,
  standing,
  timeForLevel,
  type LevelResult,
} from "@/lib/domain/levels";

const base: LevelResult = {
  id: "a", kind: "run", date: "2026-12-01", distanceM: 5000, timeSec: 1258, climbM: null,
  packKg: null, grade: null, source: "manual", estimated: false, label: null, adventureId: null,
};
const r = (p: Partial<LevelResult>): LevelResult => ({ ...base, ...p });
const today = "2026-12-25";
const hike = (mi: number, ft = 0, lb = 0, h: number | null = null) => ({
  distanceM: mi * M_PER_MI, climbM: ft * 0.3048, packKg: lb * KG_PER_LB, timeSec: h === null ? null : h * 3600,
});

describe("running", () => {
  it("matches the published table", () => {
    const table: Array<[number, number, number]> = [
      [200, 50, 27], [400, 25, 83], [800, 75, 128], [M_PER_MI, 50, 371], [5000, 25, 1908],
      [5000, 50, 1259], [10000, 99, 1785], [42195, 99, 8148], [100000, 50, 36558],
    ];
    for (const [m, level, sec] of table)
      expect(Math.abs(timeForLevel(m, level) - sec), `${m} m L${level}`).toBeLessThan(1);
  });
  it("round-trips, stays in 1-99, and rejects impossible times", () => {
    for (const m of [100, 300, 1000, 3000, 8000, 60000, 160000])
      for (const l of [1, 20, 50, 51, 98]) expect(runLevel(m, timeForLevel(m, l))).toBeCloseTo(l, 5);
    expect(runLevel(5000, 760)).toBe(99);
    expect(runLevel(5000, 99999)).toBe(1);
    expect(runLevel(5000, 700)).toBeNull();
    expect(runLevel(5000, null)).toBeNull();
    expect(runLevel(30, 10)).toBeNull();
  });
  it("sorts a run into one skill by distance", () => {
    expect([100, 200, 400, M_PER_MI, 2 * M_PER_MI, 42500, 50000].map(runSkill)).toEqual([
      "sprint", "sprint", "middle", "middle", "distance", "distance", "ultra",
    ]);
  });
});

describe("hiking", () => {
  it("scores the foot march at 50 and stops counting weight at 60 lb", () => {
    expect(hikeLevel({ distanceM: 30000, climbM: 0, packKg: 11, timeSec: 4.5 * 3600 })).toBeCloseTo(50, 0);
    expect(hikeLevel(hike(10, 0, 100))).toBe(hikeLevel(hike(10, 0, 60)));
    expect(effortKm(hike(10, 0, 60)) / effortKm(hike(10))).toBeCloseTo(1.3, 5);
  });
  it("lets pace hold a level back smoothly but never push it up", () => {
    const steady = hikeLevel(hike(15, 3300, 0, 6))!;
    expect(hikeLevel(hike(15, 3300, 0, 2))).toBe(steady);
    expect(hikeLevel(hike(15, 3300))).toBe(steady);
    expect(hikeLevel(hike(15, 3300, 0, 12))!).toBeLessThan(steady - 10);
    const held = heldBackByPace(hike(15, 3300, 0, 12), "hiking")!;
    expect(held.level).toBe(Math.floor(steady));
    expect(hikeLevel(hike(15, 3300, 0, held.underSec / 3600))).toBeCloseTo(steady, 5);
    expect(heldBackByPace(hike(15, 3300, 0, 6), "hiking")).toBeNull();
    let last = 99;
    for (let h = 15; h <= 40; h += 0.25) {
      const l = hikeLevel(hike(50, 13000, 0, h))!;
      expect(last - l).toBeLessThan(1.5);
      last = l;
    }
  });
});

describe("standing", () => {
  it("uses the past year, and shows an older best separately", () => {
    const s = standing([r({}), r({ id: "b", date: "2020-05-01", timeSec: 1000 })], "distance", today)!;
    expect(s.level).toBe(50);
    expect(s.state).toBe("proven");
    expect(s.pastBest?.result.id).toBe("b");
    expect(standing([r({ date: "2020-05-01" })], "distance", today)?.state).toBe("old");
  });
  it("is never lowered by an easy run", () => {
    expect(standing([r({}), r({ id: "b", timeSec: 2400 })], "distance", today)?.level).toBe(50);
  });
  it("counts runs as hikes, but not hikes as runs", () => {
    expect(standing([r({})], "hiking", today)?.level).toBe(8);
    expect(standing([r({ kind: "hike" })], "distance", today)).toBeNull();
  });
  it("marks a rough answer as estimated until an outing beats it", () => {
    const est = r({ id: "e", kind: "hike", estimated: true, timeSec: null, distanceM: 8000 });
    expect(standing([est], "hiking", today)?.state).toBe("estimated");
    expect(standing([est, r({ kind: "hike", timeSec: null, distanceM: 9000 })], "hiking", today)?.state).toBe("proven");
  });
  it("describes a level with a result that reaches it", () => {
    expect(levelMeaning("distance", 50, "mi")).toBe("5K in 20:58");
    for (let l = 2; l <= 99; l++) {
      const m = levelMeaning("hiking", l, "mi").match(/^([\d.]+) mi with ([\d,]+) ft/)!;
      expect(hikeLevel(hike(Number(m[1]), Number(m[2].replace(",", "")))) ?? 0).toBeGreaterThanOrEqual(l - 1e-6);
    }
  });
});

describe("outlook", () => {
  const adv = { category: "hike", distanceKm: 12.87, elevationGainM: 610, estDurationMinutes: 300 };
  const none = { level: null, effortPerHour: null };
  const fit = (level: number | null) => ({ hike: { level, effortPerHour: 5 }, run: none, bike: none, ski: none, climb: { level: null, grade: null }, swim: { longestM: null, secPerM: null }, steps: {} });
  it("says ready, stretch or not yet", () => {
    const o = outlook(adv, fit(35))!;
    expect(o.needs).toBe(35);
    expect(o.verdict).toBe("ready");
    expect(o.expectedSec! / 3600).toBeCloseTo(3.8, 1);
    expect(outlook(adv, fit(32))?.verdict).toBe("ready");
    expect(outlook(adv, fit(31))?.verdict).toBe("stretch");
    expect(outlook(adv, fit(22))?.verdict).toBe("not_yet");
    expect(outlook(adv, fit(null))?.verdict).toBeNull();
  });
  it("ignores adventures that aren't on foot and splits long trips by day", () => {
    expect(outlook({ ...adv, category: "paddle" }, fit(50))).toBeNull();
    expect(outlook({ ...adv, distanceKm: null }, fit(50))).toBeNull();
    expect(outlook({ ...adv, estDurationMinutes: 2880 }, fit(50))!.needs).toBeLessThan(30);
  });
  it("compares a climb by grade, and its walk in as a hike", () => {
    const route = { category: "climb", distanceKm: null, elevationGainM: null, estDurationMinutes: null };
    const climber = (grade: string, hiking: number | null = null) => {
      const f = fitnessFrom([r({ kind: "climb", distanceM: 0, timeSec: null, grade })], today);
      return { ...f, hike: { level: hiking, effortPerHour: null } };
    };
    const v = (g: string, mine: string) => outlook({ ...route, climbGrade: g }, climber(mine))!.verdict;
    expect(v("5.9", "5.10a")).toBe("ready");
    expect(v("5.10a", "5.10a")).toBe("ready");
    expect(v("5.10b", "5.10a")).toBe("stretch");
    expect(v("5.11a", "5.10a")).toBe("not_yet");
    expect(outlook({ ...route, climbGrade: "5.9" }, fit(50))!.verdict).toBeNull();
    expect(outlook(route, climber("5.12a"))).toBeNull();
    // The harder half decides.
    const far = { ...route, climbGrade: "5.6", distanceKm: 20, elevationGainM: 1200 };
    expect(outlook(far, climber("5.10a", 60))!.verdict).toBe("ready");
    expect(outlook(far, climber("5.10a", 10))!.verdict).toBe("not_yet");
    expect(outlook(far, climber("5.10a"))!.verdict).toBeNull();
    expect(outlookChip(outlook(far, climber("5.10a"))!)).toBe("5.6");
  });
  it("compares a swim with your longest, and a ski with your skis", () => {
    const f = fitnessFrom(
      [
        r({ kind: "swim", distanceM: 1500, timeSec: 1800 }),
        r({ kind: "swim", distanceM: 5000, timeSec: 7200, date: "2020-01-01" }),
        r({ kind: "ski", distanceM: 20000, timeSec: 7200, climbM: 200 }),
      ],
      today
    );
    const at = (category: string, distanceKm: number) =>
      outlook({ category, distanceKm, elevationGainM: null, estDurationMinutes: null }, f)!;
    expect(at("swim", 1.8).verdict).toBe("ready");
    expect(at("swim", 2.5).verdict).toBe("stretch");
    expect(at("swim", 4).verdict).toBe("not_yet");
    expect(at("swim", 1).expectedSec).toBe(1200);
    expect(outlookChip(at("swim", 1))).toBeNull();
    expect(at("ski", 20).verdict).toBe("ready");
    expect(at("ski", 60).verdict).toBe("not_yet");
    expect(at("hike", 10).verdict).toBeNull();
  });
  it("judges a run adventure on runs only", () => {
    const f = fitnessFrom([r({ kind: "hike", distanceM: 30000, timeSec: 20000 })], today);
    expect(f.hike.level).toBeGreaterThan(40);
    expect(f.run.level).toBeNull();
  });
});

describe("cardio text boxes", () => {
  it("round-trips miles, feet and pounds", () => {
    const d = { ...BLANK_CARDIO, dist: "5.25", h: "0", m: "42", s: "0", climb: "500", pack: "20" };
    const c = draftToCardio(d, "mi", "lb");
    expect(cardioToDraft(c, "mi", "lb")).toEqual(d);
    expect(formatCardio(c, "mi", "lb")).toBe("5.25 mi · 42:00 · 8:00/mi · 500 ft up · 20 lb pack");
  });
  it("treats blanks and junk as not given", () => {
    expect(draftToCardio({ ...BLANK_CARDIO, dist: "abc", climb: "-5" }, "km", "kg")).toEqual({
      distanceM: null, timeSec: null, climbM: null, packKg: null,
    });
  });
});
