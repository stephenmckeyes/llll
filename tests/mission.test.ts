import { describe, expect, it } from "vitest";

import { M_PER_FT, M_PER_MI } from "@/lib/domain/cardio";
import { workoutPlanSchema } from "@/lib/domain/entries";
import {
  byWeek,
  cautions,
  countdown,
  falls,
  firstOf,
  goalOfAdventure,
  goalOfRace,
  goalOfText,
  isEndurance,
  knownStart,
  longDayRow,
  climbNote,
  distanceMarks,
  longDays,
  MISSION_KINDS,
  nextStep,
  nextWeekday,
  onDays,
  parseMissionPlan,
  pickNearby,
  readyOn,
  saySize,
  triWorkout,
  weekFor,
  weeksNeeded,
} from "@/lib/domain/mission";

const mi = (n: number) => n * M_PER_MI;
const ft = (n: number) => n * M_PER_FT;

describe("what kind of goal it is", () => {
  it("reads people's own words", () => {
    const kinds = {
      "Run a half marathon": "run",
      "first 5k": "run",
      "Climb Denali": "climb",
      "hike Flattop with dad": "hike",
      "Summit Mt. Whitney": "hike",
      "ride my bike to Seward": "bike",
      "learn to snowboard": "downhill",
      "10 pull-ups": "strength",
      "Pass my nursing exam": "learn",
      "get back in shape": "fitness",
      "go skydiving": "skydive",
      "swim a mile": "swim",
      "Open a bakery": "other",
    };
    for (const [text, kind] of Object.entries(kinds)) expect([text, goalOfText(text).kind]).toEqual([text, kind]);
  });
  it("finds how far", () => {
    expect(goalOfText("run a half marathon").size?.distanceM).toBe(21_097);
    expect(goalOfText("Run a marathon in under 4 hours").size?.distanceM).toBe(42_195);
    expect(goalOfText("hike 12 miles with 3,000 ft").size).toEqual({ distanceM: mi(12), climbM: ft(3000) });
    expect(goalOfText("my first 10k").size?.distanceM).toBe(10_000);
    expect(goalOfText("50 miler").size?.distanceM).toBeCloseTo(mi(50));
    expect(goalOfText("start running").size).toBeNull();
    expect(goalOfText("run every day in 2027").size).toBeNull();
  });
  it("reads an adventure, one day of it at a time", () => {
    const trip = { category: "hike", distanceKm: 40, elevationGainM: 2000, estDurationMinutes: 2 * 1440 };
    expect(goalOfAdventure(trip)).toEqual({ kind: "hike", size: { distanceM: 20_000, climbM: 1000 } });
    expect(goalOfAdventure({ ...trip, category: "camp" }).kind).toBe("hike");
    expect(goalOfAdventure({ category: "skydive", distanceKm: null, elevationGainM: null, estDurationMinutes: null })).toEqual({ kind: "skydive", size: null });
  });
});

describe("races", () => {
  const race = { category: "run", distanceKm: 42.2, elevationGainM: 250, estDurationMinutes: 300, races: ["half" as const, "marathon" as const] };
  it("trains for the distance they typed, at a race that has more than one", () => {
    expect(goalOfText("1/2 marathon").size?.distanceM).toBe(21_097);
    expect(goalOfAdventure(race, "half")).toEqual({ kind: "run", size: { distanceM: 21_097, climbM: 0 } });
    // The race's own numbers know its hills.
    expect(goalOfAdventure(race, "marathon").size).toEqual({ distanceM: 42_200, climbM: 250 });
    expect(goalOfAdventure(race).size?.distanceM).toBe(42_200);
  });
  it("splits a triathlon in three", () => {
    expect(goalOfText("Olympic triathlon")).toEqual({ kind: "triathlon", size: null, tri: "tri_olympic" });
    expect(goalOfText("try a triathlon")).toEqual({ kind: "triathlon", size: null, tri: null });
    const tri = { category: "triathlon", distanceKm: null, elevationGainM: null, estDurationMinutes: null };
    expect(goalOfAdventure({ ...tri, races: ["tri_sprint", "tri_olympic"] }).tri).toBeNull();
    expect(goalOfAdventure({ ...tri, races: ["tri_sprint", "tri_olympic"] }, "tri_sprint").tri).toBe("tri_sprint");
    expect(goalOfAdventure({ ...tri, races: ["tri_full"] }).tri).toBe("tri_full");
    expect(weekFor(goalOfRace("tri_sprint")).filter((i) => i.long).map((i) => i.leg)).toEqual(["swim", "run", "bike"]);
    expect(weekFor({ kind: "triathlon", size: null, tri: null }).some((i) => i.long)).toBe(false);
    const w = triWorkout("tri_sprint", "mi");
    expect(workoutPlanSchema.safeParse(w).success).toBe(true);
    expect(w.exercises.map((x) => x.distanceM)).toEqual([750, 20_000, 5_000]);
  });
  it("starts an official race with signing up", () => {
    const [first] = weekFor(goalOfRace("half"), [], { name: "Chicago Marathon", url: "https://example.org" });
    expect(first).toMatchObject({ name: "Sign up for Chicago Marathon", days: [], notes: "https://example.org" });
  });
  it("still reads a mission saved before triathlons", () => {
    const old = { kind: "run", size: null, from: null, longId: null, dayId: null, unit: "mi" };
    expect(parseMissionPlan(old)).toMatchObject({ kind: "run", tri: null, legs: [] });
  });
});

describe("more days than advised", () => {
  const weeks = longDays("run", { distanceM: 21_097, climbM: 0 }, null, firstOf("2027-01-04", ["sat", "wed"]), "2027-03-06");
  it("puts the same distance on every day picked that week, and nothing on or after the day itself", () => {
    const all = onDays(weeks, ["wed", "sat"], "2027-03-06");
    expect(all[0].date).toBe("2027-01-06");
    expect(all[1]).toEqual({ ...all[0], date: "2027-01-09" });
    expect(all.every((d, i) => i === 0 || d.date > all[i - 1].date)).toBe(true);
    expect(all[all.length - 1].date < "2027-03-06").toBe(true);
    expect(onDays(weeks, ["wed"], "2027-03-06")).toEqual(weeks);
  });
  it("says so for a second long day, strength twice in a row, and a week without a day off", () => {
    const long = { key: "long", days: ["wed", "sat"] as const, long: true };
    const c = cautions("run", [{ ...long, days: [...long.days] }]);
    expect(c.long).toMatchObject({ title: "More than one long run a week", days: ["sat"] });
    // The one suggested stays as it is, whichever day comes first in the week.
    expect(cautions("run", [{ ...long, days: ["mon", "sat"], keep: "sat" }]).long.days).toEqual(["mon"]);
    expect(cautions("run", weekFor(goalOfRace("half")))).toEqual({});
    expect(cautions("strength", [{ key: "main", days: ["sun", "mon", "thu"], strength: true }]).main.days).toEqual(["mon"]);
    const daily = { key: "mid", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const };
    expect(cautions("run", [{ ...daily, days: [...daily.days] }]).week.title).toBe("No day off");
    // Walking or practicing every day is fine.
    expect(cautions("fitness", weekFor({ kind: "fitness", size: null }))).toEqual({});
    expect(cautions("learn", [{ ...daily, days: [...daily.days] }])).toEqual({});
  });
  it("has nothing to say about any week it suggests itself", () => {
    for (const kind of MISSION_KINDS) {
      const goal = kind === "triathlon" ? goalOfRace("tri_olympic") : { kind, size: isEndurance(kind) ? { distanceM: 10_000, climbM: 0 } : null };
      expect([kind, cautions(kind, weekFor(goal))]).toEqual([kind, {}]);
    }
  });
});

describe("the long day", () => {
  const goal = { distanceM: 21_097, climbM: 0 };
  const from = { distanceM: mi(3), climbM: 0 };
  const start = "2027-01-02";
  const ready = readyOn("run", goal, from, start);
  const plan = longDays("run", goal, from, start, ready);

  it("never grows more than 10% past the longest run so far", () => {
    let longest = from.distanceM;
    for (const d of plan) {
      expect(d.distanceM).toBeLessThanOrEqual(longest * 1.1 + 1);
      longest = Math.max(longest, d.distanceM);
    }
  });
  it("gets to about 85% of it, then eases off the week before", () => {
    expect(Math.max(...plan.map((d) => d.share))).toBeCloseTo(0.85, 2);
    expect(plan[plan.length - 1].easy).toBe(true);
    expect(plan[plan.length - 1].share).toBeLessThan(0.5);
    expect(falls(plan)).toBe(false);
    expect(plan.filter((d) => d.easy).length).toBeGreaterThan(2);
  });
  it("says when the date is too soon, and still doesn't jump", () => {
    const rushed = longDays("run", goal, from, start, "2027-02-01");
    expect(falls(rushed)).toBe(true);
    expect(rushed.length).toBe(5);
    expect(rushed[1].distanceM).toBeLessThanOrEqual(from.distanceM * 1.1 + 1);
  });
  it("with time to spare it rises evenly instead of early", () => {
    const calm = longDays("run", goal, from, start, "2027-12-01");
    expect(calm[1].distanceM / calm[0].distanceM).toBeLessThan(1.06);
    expect(falls(calm)).toBe(false);
  });
  it("doesn't grow for someone who's already there", () => {
    expect(weeksNeeded("hike", { distanceM: mi(3.4), climbM: ft(1350) }, { distanceM: mi(8), climbM: ft(2000) })).toBe(3);
    const d = longDays("hike", { distanceM: mi(3.4), climbM: ft(1350) }, { distanceM: mi(8), climbM: ft(2000) }, start, "2027-02-06");
    expect(Math.max(...d.map((x) => x.share))).toBeCloseTo(0.85, 5);
  });
  it("starts small from nothing, and always ends", () => {
    for (const kind of MISSION_KINDS.filter(isEndurance)) {
      const big = { distanceM: 160_000, climbM: 3000 };
      expect(weeksNeeded(kind, big, null)).toBeLessThanOrEqual(52);
      expect(longDays(kind, big, null, start, "2028-06-01")[0].share).toBeLessThan(0.1);
    }
  });
  it("becomes a day with words and a workout Complete can open", () => {
    const row = longDayRow("hike", { date: start, share: 0.5, easy: false, distanceM: mi(4.6), climbM: ft(1130) }, "mi");
    expect(row.notes).toBe("About 4.5 mi with 1,100 ft of climb.");
    expect(workoutPlanSchema.safeParse(row.workout).success).toBe(true);
    expect(row.workout.exercises[0].distanceM).toBe(Math.round(mi(4.5)));
    expect(saySize("swim", { distanceM: 480, climbM: 0 }, "km")).toBe("500 m");
    expect(saySize("run", { distanceM: 12_300, climbM: 5 }, "km")).toBe("12 km");
  });
});

describe("the week", () => {
  it("offers at least one thing to do for every kind, and few of them", () => {
    for (const kind of MISSION_KINDS) {
      const week = weekFor({ kind, size: null });
      expect(week.filter((i) => !i.extra).length).toBeGreaterThan(0);
      expect(week.filter((i) => !i.extra).length).toBeLessThanOrEqual(3);
      expect(week.some((i) => i.long)).toBe(false);
      expect(new Set(week.map((i) => i.key)).size).toBe(week.length);
    }
  });
  it("adds the certificate it takes", () => {
    expect(weekFor({ kind: "dive", size: null }, ["Open water diver"]).at(-1)?.name).toBe("Sign up for: Open water diver");
  });
  it("finds the next Saturday, today included", () => {
    expect(nextWeekday("2026-12-31", "sat")).toBe("2027-01-02");
    expect(nextWeekday("2027-01-02", "sat")).toBe("2027-01-02");
  });
});

describe("where it stands", () => {
  it("counts down in the unit people think in", () => {
    const today = "2026-12-31";
    expect(countdown("2026-12-31", today)).toBe("today");
    expect(countdown("2027-01-10", today)).toBe("in 10 days");
    expect(countdown("2027-02-13", today)).toBe("in 6 weeks");
    expect(countdown("2027-06-30", today)).toBe("in 6 months");
    expect(countdown("2026-12-01", today)).toBeNull();
    expect(countdown(null, today)).toBeNull();
  });
  it("offers one next step at a time, in order", () => {
    const m = { targetDate: "2027-06-01", today: "2026-12-31", weekly: 2, everDone: 0, withFriends: 0, road: "a", adventure: true, invited: false };
    expect(nextStep({ ...m, weekly: 0 }).kind).toBe("plan-week");
    expect(nextStep(m).kind).toBe("keep-going");
    expect(nextStep({ ...m, everDone: 1 }).kind).toBe("friend");
    expect(nextStep({ ...m, everDone: 1, away: true }).kind).toBe("back");
    expect(nextStep({ ...m, everDone: 1, withFriends: 1 }).kind).toBe("keep-going");
    expect(nextStep({ ...m, everDone: 3, withFriends: 1 })).toEqual({ kind: "road", adventureId: "a" });
    expect(nextStep({ ...m, everDone: 3, withFriends: 1, targetDate: "2027-01-15" }).kind).toBe("invite");
    expect(nextStep({ ...m, targetDate: "2026-12-30" }).kind).toBe("did-it");
  });
});

describe("starting points", () => {
  it("uses the biggest recent one of that kind", () => {
    const r = (kind: "run" | "hike", date: string, km: number) =>
      ({ id: date + km, kind, date, distanceM: km * 1000, timeSec: null, climbM: null, packKg: null, grade: null, source: "manual", estimated: false, label: null, adventureId: null }) as const;
    const all = [r("run", "2026-12-01", 5), r("run", "2026-12-20", 8), r("run", "2026-01-01", 30), r("hike", "2026-12-20", 20)];
    expect(knownStart(all, "run", "2026-12-31")).toEqual({ distanceM: 8000, climbM: 0 });
    expect(knownStart(all, "bike", "2026-12-31")).toBeNull();
  });
  it("offers a small, a middling and a big hike nearby, and other kinds", () => {
    const at = (id: string, category: string, distanceKm: number | null, lat = 61.2) => ({ id, category, distanceKm, lat, lng: -149.9, elevationGainM: 0, estDurationMinutes: null });
    const list = [
      ...[2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((km) => at(`h${km}`, "hike", km)),
      at("bike", "bike", 10), at("sky", "skydive", null), at("sky2", "skydive", null, 61.3), at("far", "surf", null, 40),
    ];
    expect(pickNearby(list, { lat: 61.2, lng: -149.9 }).map((a) => a.id)).toEqual(["h8", "h14", "h20", "bike", "sky"]);
    expect(pickNearby(list, { lat: 0, lng: 0 })).toEqual([]);
  });
});

describe("one point a week", () => {
  it("joins the long days of a week: done once any of them is", () => {
    const day = (date: string, share: number, done = false, missed = false) => ({ date, share, done, missed });
    expect(byWeek([day("2027-01-02", 0.4, true), day("2027-01-03", 0.5, false, true), day("2027-01-09", 0.6)])).toEqual([
      day("2027-01-02", 0.5, true),
      day("2027-01-09", 0.6),
    ]);
  });
});

describe("the chart's words and lines", () => {
  const goal = { distanceM: 21_097, climbM: 0 };
  it("draws a few round distances, clear of the goal's own label", () => {
    expect(distanceMarks(13.1)).toEqual([5, 10]);
    expect(distanceMarks(26.2)).toEqual([10, 20]);
    expect(distanceMarks(42.2)).toEqual([10, 20, 30]);
    expect(distanceMarks(6.2)).toEqual([2, 4]);
    expect(distanceMarks(100)).toEqual([25, 50, 75]);
    expect(distanceMarks(4224)).toEqual([1000, 2000, 3000]);
    for (let g = 0.4; g < 9000; g *= 1.07) expect(distanceMarks(g).length).toBeLessThanOrEqual(4);
  });
  it("says what it builds up to and why it dips", () => {
    const weeks = longDays("run", goal, { distanceM: 3 * M_PER_MI, climbM: 0 }, "2027-01-09", "2027-07-03");
    expect(climbNote("run", weeks, goal, "mi")).toMatch(/^From 3 mi to 1\d mi, a little farther most weeks, so 13 mi is within reach\. The dips are easier weeks, so you recover\.$/);
  });
  it("doesn't promise the goal when there's too little time", () => {
    const weeks = longDays("run", goal, { distanceM: 3 * M_PER_MI, climbM: 0 }, "2027-01-09", "2027-02-01");
    expect(climbNote("run", weeks, goal, "mi")).not.toMatch(/within reach/);
  });
  it("doesn't say farther when they're already there", () => {
    const weeks = longDays("run", goal, { distanceM: 20 * M_PER_MI, climbM: 0 }, "2027-01-09", "2027-03-06");
    expect(climbNote("run", weeks, goal, "mi")).toMatch(/^You can already go about this far/);
  });
});
