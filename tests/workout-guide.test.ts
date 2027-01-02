import { describe, expect, it } from "vitest";

import { AIMS, bodiesFor, coverage, moveTo, planWeek, putTheirs, restNotes, sayCoverage, slotsFor, weightFor, withWeights, type Answers } from "@/lib/domain/workout-guide";
import { easeBack, firstMonday, goalsOf, nextGoal, phaseOf, readiness, readyAgain, sayWeek, withGoals, type Grow, type PlanAim } from "@/lib/domain/workout-growth";
import { roadOf } from "@/lib/domain/workout-road";
import { exerciseLines, parseWorkoutPlan, scoreWorkouts, sessionsOnDate, type Session, type WorkoutPlan } from "@/lib/domain/workout-plan";
import { addDays, daysBetween } from "@/lib/domain/mission";
import { scoreSets } from "@/lib/domain/strength";

const US = { unit: "lb" as const, distUnit: "mi" as const };
const TODAY = "2027-01-04"; // a Monday
const MI = 1609.344;
const base: Answers = { aims: ["fitness"], split: "any", lifted: "some", gear: "gym", cardio: "run", from: {}, goals: [], days: 4, perDay: 1, minutes: 45 };
const week = (a: Partial<Answers>, known: Parameters<typeof planWeek>[1] = []) => planWeek({ ...base, ...a }, known, US, TODAY);
const slots = (s: Session[]) => s.map((x) => x.slot).sort().join(" ");
const plan = (sessions: Session[], grow: Grow | null = null): WorkoutPlan => ({ length: 7, start: TODAY, sessions, grow });

describe("which workouts a week gets", () => {
  it("fills every week it can be asked for, and each one can be saved", () => {
    for (const aim of AIMS)
      for (const days of [1, 2, 3, 4, 5, 6, 7])
        for (const perDay of [1, 2] as const)
          for (const gear of ["gym", "dumbbells", "body"] as const) {
            const s = week({ aims: [aim.key], days, perDay, gear, lifted: days % 2 ? "new" : "regular", minutes: 30 });
            // Two a day has fewer when there's nothing useful left to add.
            expect(s.length).toBeGreaterThanOrEqual(perDay === 1 ? days : Math.min(days + 1, 7));
            expect(s.length).toBeLessThanOrEqual(days * perDay);
            expect(new Set(s.map((x) => `${x.days[0]} ${x.name}`)).size, `${aim.key} ${days}x${perDay} ${gear}`).toBe(s.length);
            expect(new Set(s.flatMap((x) => x.days)).size).toBe(days);
            expect(parseWorkoutPlan(plan(s))?.sessions.length).toBe(s.length);
          }
  });
  it("has the long day first for a distance, and lifting first for strength", () => {
    expect(slots(week({ aims: ["distance"], days: 3 }))).toBe("easy hard long");
    expect(slots(week({ aims: ["strength"], days: 3 }))).toBe("lift lift lift");
    expect(slots(week({ aims: ["strength", "distance"], days: 4 }))).toBe("easy lift lift long");
    expect(slots(week({ aims: ["climbing"], days: 3 }))).toBe("climb climb lift");
  });
  it("keeps hard cardio to two days until the week is full", () => {
    for (const aims of [["anaerobic", "middle", "sprint"], ["power", "anaerobic"]] as const)
      expect(slotsFor({ aims: [...aims], cardio: "run", days: 5, perDay: 1 }).filter((w) => w.slot === "hard" || w.slot === "sprint").length).toBeLessThanOrEqual(2);
  });
  it("gives each sport its own long day", () => {
    const s = week({ aims: ["hiking", "cycling"], days: 5 });
    expect(s.filter((x) => x.slot === "long").map((x) => x.name).sort()).toEqual(["Long hike", "Long ride"]);
  });
});

describe("splitting the lifting", () => {
  it("is whole body until there are four days for it", () => {
    expect(bodiesFor("any", 3)).toEqual(["all", "all", "all"]);
    expect(bodiesFor("any", 4)).toEqual(["upper", "lower", "upper", "lower"]);
  });
  it("does what they like when there are days for it", () => {
    expect(bodiesFor("ppl", 3)).toEqual(["push", "pull", "lower"]);
    expect(bodiesFor("ppl", 2)).toEqual(["all", "all"]);
    expect(bodiesFor("halves", 3)).toEqual(["upper", "lower", "upper"]);
  });
  it("covers every part of the body at least twice, and says so", () => {
    for (const gear of ["gym", "dumbbells"] as const)
      for (const lifted of ["new", "some", "regular"] as const) {
        const s = week({ aims: ["strength"], days: 4, minutes: 60, gear, lifted });
        expect(coverage(s).filter((a) => a.days < 1)).toEqual([]);
      }
    expect(sayCoverage(week({ aims: ["strength"], days: 2, minutes: 60 }))).toMatch(/^Trains your whole body/);
    expect(sayCoverage(week({ aims: ["distance"], days: 3 }))).toBeNull();
  });
});

describe("what each workout has", () => {
  it("lifts heavy for strength and light for endurance, and gets easier exercises when new", () => {
    const heavy = week({ aims: ["strength"], days: 2 })[0].workout!.exercises[0];
    expect([heavy.sets, heavy.target, heavy.restSec]).toEqual([3, 5, 180]);
    const light = week({ aims: ["muscular"], days: 2 })[0].workout!.exercises[0];
    expect([light.target, light.restSec]).toEqual([15, 60]);
    const first = week({ aims: ["strength"], days: 2, lifted: "new" })[0].workout!.exercises;
    expect(first[0].name).toBe("Goblet squat");
    expect(first.every((e) => e.sets === 2)).toBe(true);
  });
  it("fits the time: a short one has fewer exercises", () => {
    const n = (minutes: number) => week({ aims: ["fitness"], days: 2, minutes }).find((s) => s.slot === "lift")!.workout!.exercises.length;
    expect(n(30)).toBeLessThan(n(90));
  });
  it("starts from what they've lifted, with two reps to spare", () => {
    const known = scoreSets([{ id: "1", date: "2026-12-20", lift: "Squat", reps: 5, kg: 100, source: "workout", label: null }], []);
    expect(weightFor("Squat", 5, known, "kg")).toBe(92.5);
    expect(weightFor("Bench press", 5, known, "kg")).toBeNull();
    const s = week({ aims: ["strength"], days: 2 }, known);
    expect(s.flatMap((x) => x.workout!.exercises).find((e) => e.name === "Squat")!.weight).toBe(205);
  });
  it("gives a split they picked the days it needs, and never the same thing twice in a day", () => {
    const s = week({ aims: ["fitness"], days: 5, perDay: 1.5, split: "ppl" });
    expect(s.filter((x) => x.slot === "lift").map((x) => x.body).sort()).toEqual(["lower", "pull", "push"]);
    expect(week({ aims: ["fitness"], days: 5, split: "ppl" }).filter((x) => x.slot === "lift")).toHaveLength(3);
    expect(week({ aims: ["distance"], days: 2, split: "ppl" }).filter((x) => x.slot === "lift").every((x) => x.body === "all")).toBe(true);
    for (const days of [3, 4, 5, 6]) {
      const all = week({ aims: ["fitness"], days, perDay: 1.5 }).map((x) => x.days[0] + " " + x.slot);
      expect(new Set(all).size, String(days)).toBe(all.length);
    }
  });
  it("never makes a long run more than about 10% longer than the longest of the last month", () => {
    for (const [from, to, date] of [[3, 13.1, "2027-05-29"], [3, 13.1, "2027-04-01"], [6, 26.2, "2027-06-12"], [3, null, ""]] as const) {
      const goal = to ? { kind: "run" as const, size: { distanceM: to * MI, climbM: 0 }, date } : null;
      const start = { distanceM: from * MI, climbM: 0 };
      const s = week({ aims: ["distance"], days: 3, from: { run: start }, goals: goal ? [{ kind: "run", size: goal.size, date }] : [] }).find((x) => x.slot === "long")!;
      const g: Grow = { since: TODAY, test: false, lifted: null, goal: goal && { name: "Race", date, heavy: false, sport: "run", size: goal.size, from: start } };
      const far = Array.from({ length: to ? 12 : 16 }, (_, w) => sessionsOnDate(plan([s], g), addDays(TODAY, s.days[0] + 7 * w))[0].workout!.exercises[0].distanceM!);
      far.forEach((m, i) => expect(m / Math.max(start.distanceM, ...far.slice(Math.max(0, i - 4), i)), `${from} to ${to}, week ${i + 1}`).toBeLessThan(1.13));
    }
  });
  it("never has an easy day longer than what they can do", () => {
    const run = (a: Partial<Answers>) => week({ aims: ["distance"], days: 4, minutes: 60, ...a });
    const easy = (s: Session[]) => s.find((x) => x.slot === "easy")!;
    // 3 miles is about half an hour.
    const three = run({ from: { run: { distanceM: 3 * MI, climbM: 0 } } });
    expect(easy(three).minutes).toBe(25);
    expect(three.find((x) => x.slot === "hard")!.workout!.exercises[0]).toMatchObject({ sets: 6, timeSec: 60 });
    const none = run({ from: { run: null } });
    expect([easy(none).minutes, none.find((x) => x.slot === "long")!.minutes]).toEqual([25, 30]);
    expect(easy(none).notes).toMatch(/^Walk whenever/);
    expect(easy(run({ from: { run: { distanceM: 10 * MI, climbM: 0 } } })).minutes).toBe(60);
    expect(easy(week({ aims: ["hiking"], days: 4, minutes: 45 })).minutes).toBe(45);
  });
  it("starts the long day where they are, on the way to the goal", () => {
    const long = (a: Partial<Answers>) => week({ aims: ["distance"], ...a }).find((s) => s.slot === "long")!.workout!.exercises[0];
    expect(long({}).timeSec).toBeGreaterThan(0);
    expect(long({ from: { run: { distanceM: 6 * MI, climbM: 0 } } }).distanceM).toBeCloseTo(6 * MI, 3);
  });
});

describe("the order of the days", () => {
  it("leaves nothing to warn about in an ordinary week", () => {
    for (const aims of [["fitness"], ["distance"], ["hiking"], ["fat"], ["cycling"]] as Answers["aims"][])
      for (const days of [2, 3, 4]) expect(restNotes(week({ aims, days })).map((n) => n.text)).toEqual([]);
  });
  it("puts the long day on the weekend", () => {
    for (const days of [3, 4, 5]) expect(week({ aims: ["hiking"], days }).find((s) => s.slot === "long")!.days[0]).toBeGreaterThanOrEqual(5);
  });
  it("says what two days of the same muscles, and legs before a fast day, will feel like", () => {
    const s = week({ aims: ["strength"], days: 3 });
    const close = s.map((x, i) => ({ ...x, days: [i] }));
    expect(restNotes(close)[0].text).toBe("Mon and Tue train the same muscles. A day between them helps.");
    const run = week({ aims: ["distance"], days: 3 }).find((x) => x.slot === "hard")!;
    expect(restNotes([{ ...s[0], body: "lower", days: [6] }, { ...run, days: [0] }])[0].text).toBe("Intervals comes the day after legs, so it will feel harder than it should.");
  });
  it("swaps two days, or adds to one when it can hold two", () => {
    const s = week({ aims: ["distance"], days: 3 });
    const [a, b] = s;
    const swapped = moveTo(s, a.id, b.days[0], 1);
    expect(swapped.find((x) => x.id === a.id)!.days).toEqual(b.days);
    expect(swapped.find((x) => x.id === b.id)!.days).toEqual(a.days);
    expect(moveTo(s, a.id, b.days[0], 2).filter((x) => x.days[0] === b.days[0]).length).toBe(2);
  });
});

describe("as the weeks go by", () => {
  const grow = (x: Partial<Grow> = {}): Grow => ({ since: TODAY, test: false, lifted: null, goal: null, ...x });
  const on = (p: WorkoutPlan, date: string) => sessionsOnDate(p, date)[0]?.workout?.exercises[0];
  it("builds for three weeks and eases off in the fourth", () => {
    expect(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01"].map((d) => phaseOf(grow(), d).phase)).toEqual(["build", "build", "build", "easy", "build"]);
  });
  const half = (test: boolean): WorkoutPlan => {
    const goal = { kind: "run" as const, size: { distanceM: 13.1 * MI, climbM: 0 }, date: "2027-05-29" };
    const from = { distanceM: 3 * MI, climbM: 0 };
    const s = week({ aims: ["distance", "strength"], days: 4, from: { run: from }, goals: [goal] });
    return plan(s, grow({ test, goal: { name: "Half", date: goal.date, heavy: false, sport: "run", size: goal.size, from } }));
  };
  const longOn = (p: WorkoutPlan, w: number) => {
    const s = p.sessions.find((x) => x.slot === "long")!;
    const d = sessionsOnDate(p, addDays(TODAY, 7 * w + s.days[0])).find((x) => x.id === s.id)!;
    return { m: d.workout!.exercises[0].distanceM!, notes: d.notes };
  };
  it("makes the long day easier in the same week as everything else", () => {
    for (const test of [true, false])
      for (let w = 1; w < 18; w++) {
        const now = longOn(half(test), w);
        const easy = phaseOf(half(test).grow!, addDays(TODAY, 7 * w + 5)).phase === "easy";
        expect(now.m < longOn(half(test), w - 1).m, `week ${w + 1}, test ${test}`).toBe(easy);
        expect(now.notes.includes("An easier week"), `week ${w + 1}, test ${test}`).toBe(easy);
      }
  });
  it("leaves the day it's for alone", () => {
    const p = half(true);
    const daily = { ...p, sessions: p.sessions.map((s) => ({ ...s, days: [0, 1, 2, 3, 4, 5, 6] })) };
    expect(sessionsOnDate(daily, "2027-05-29")).toEqual([]);
    expect(sessionsOnDate(daily, "2027-05-28").length).toBeGreaterThan(0);
  });
  it("steps back after a break, once, and only when it's been two weeks", () => {
    const p = half(true);
    const g = p.grow!;
    const last = addDays(TODAY, 7 * 9 + 5);
    expect(easeBack(g, p.sessions, last, addDays(last, 13))).toBeNull();
    const today = addDays(last, 16);
    const eased = easeBack(g, p.sessions, last, today)!;
    const q = { ...p, grow: eased };
    expect(eased).toMatchObject({ test: false, back: "2027-03-29" });
    expect(easeBack(eased, p.sessions, last, today)).toBeNull();
    expect(phaseOf(eased, eased.back!)).toMatchObject({ phase: "build", built: 3 });
    // Less than they'd done, more than where they began, and then up again with the easier week where it belongs.
    const from = Math.round(daysBetween(TODAY, eased.back!) / 7);
    const then = [0, 1, 2, 3, 4].map((w) => longOn(q, from + w).m);
    expect(then[0]).toBeLessThan(longOn(p, 9).m);
    expect(then[0]).toBeGreaterThan(longOn(p, 0).m);
    expect([then[1] > then[0], then[2] > then[1], then[3] < then[2], then[4] > then[2]]).toEqual([true, true, true, true]);
    // There was no slack before the day, so it's later now. With time to spare nothing is said.
    expect(readyAgain(eased, p.sessions)).toEqual({ name: "Half", on: "2027-07-10" });
    expect(readyAgain({ ...eased, goal: { ...eased.goal!, date: "2027-08-14" } }, p.sessions)).toBeNull();
    // Gone again right after: back further still.
    expect(phaseOf(easeBack(eased, p.sessions, last, addDays(eased.back!, 20))!, "2027-04-19").built).toBe(0);
  });
  it("starts over when it never got going, and says when there's no time left", () => {
    const p = half(true);
    expect(easeBack(p.grow!, p.sessions, null, addDays(TODAY, 21))).toMatchObject({ since: addDays(TODAY, 21), test: true });
    const late = easeBack(p.grow!, p.sessions, addDays(TODAY, 40), addDays(TODAY, 98))!;
    expect(readyAgain(late, p.sessions)!.on > "2027-05-29").toBe(true);
    expect(easeBack(p.grow!, p.sessions, addDays(TODAY, 40), "2027-05-20")).toBeNull();
  });
  it("adds a rep, then a rep, then weight", () => {
    const known = scoreSets([{ id: "1", date: "2026-12-20", lift: "Squat", reps: 5, kg: 100, source: "workout", label: null }], []);
    const s = week({ aims: ["strength"], days: 2 }, known).filter((x) => x.workout!.exercises[0].name === "Squat").map((x) => ({ ...x, days: [0] }));
    const p = plan(s, grow());
    const at = (d: string) => { const e = on(p, d)!; return [e.sets, e.target, e.weight]; };
    expect(at("2027-01-04")).toEqual([3, 5, 205]);
    expect(at("2027-01-11")).toEqual([3, 6, 205]);
    expect(at("2027-01-18")).toEqual([3, 7, 205]);
    expect(at("2027-01-25")).toEqual([2, 5, 215]);
    expect(at("2027-02-01")).toEqual([3, 5, 215]);
    // Weights set to what they can lift now: it grows from there instead of on top.
    expect(on(plan(s, grow({ lifted: "2027-02-01" })), "2027-02-01")!.weight).toBe(205);
  });
  it("starts with a test week when they want one, and only tests each thing once", () => {
    const s = week({ aims: ["fitness"], days: 4 });
    const p = plan(s, grow({ test: true }));
    const days = Array.from({ length: 7 }, (_, i) => sessionsOnDate(p, `2027-01-${String(4 + i).padStart(2, "0")}`)).flat();
    expect(days.filter((x) => x.name.startsWith("TEST: ")).length).toBe(2);
    expect(phaseOf(p.grow!, "2027-01-11")).toMatchObject({ phase: "build", built: 0 });
  });
  it("grows the long run to the goal and goes light before it", () => {
    const goal = { name: "Half", date: "2027-05-01", heavy: false, sport: "run" as const, size: { distanceM: 21097, climbM: 0 }, from: { distanceM: 6 * MI, climbM: 0 } };
    const s = week({ aims: ["distance"], days: 3, from: { run: goal.from }, goals: [{ kind: "run", size: goal.size, date: goal.date }] });
    const long = s.find((x) => x.slot === "long")!;
    const p = plan([{ ...long, days: [5] }], grow({ goal }));
    const km = ["2027-01-09", "2027-03-06", "2027-04-17", "2027-04-24"].map((d) => on(p, d)!.distanceM! / 1000);
    expect(km[0]).toBeLessThan(km[1]);
    expect(Math.max(...km)).toBeLessThan(21.1);
    expect(km[3]).toBeLessThan(km[2]);
    expect(phaseOf(p.grow!, "2027-04-28").phase).toBe("taper");
    expect(phaseOf(p.grow!, "2027-05-02").phase).toBe("after");
  });
  it("starts on the first Monday with a week in front of it", () => {
    expect(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-10"].map(firstMonday)).toEqual(["2027-01-04", "2027-01-04", "2027-01-11", "2027-01-11"]);
  });
  it("never changes a plan that didn't ask for it", () => {
    const s = week({ days: 3 });
    expect(sessionsOnDate(plan(s), "2027-03-01").map((x) => exerciseLines(x.workout))).toEqual(s.filter((x) => x.days[0] === 0).map((x) => exerciseLines(x.workout)));
  });
});

describe("weights from what they've logged", () => {
  it("fills in what's empty and only goes up", () => {
    const s = week({ aims: ["strength"], days: 2 });
    const known = scoreSets([{ id: "1", date: "2027-01-05", lift: "Bench press", reps: 5, kg: 80, source: "workout", label: null }], []);
    const { sessions, changes } = withWeights(s, known);
    expect(changes).toEqual([{ name: "Bench press", from: null, to: 165 }]);
    expect(withWeights(sessions, known).changes).toEqual([]);
  });
  it("puts a workout they already wrote in place of one like it", () => {
    const s = week({ days: 4 });
    const theirs = { ...US, exercises: [{ id: "x1", name: "My lift", sets: 3, target: 5, measure: "reps" as const, weight: null, restSec: 90 }] };
    const next = putTheirs(s, theirs, "Garage day");
    expect(next.filter((x) => x.name === "Garage day" && x.slot === "lift").length).toBe(1);
    expect(next.length).toBe(s.length);
  });
});

it("scores a guided week well for health", () => {
  expect(scoreWorkouts(plan(week({ days: 5, minutes: 45 }))).level).toBeGreaterThan(65);
});

describe("several goals", () => {
  const M = 1609.344;
  const half: PlanAim = { name: "Half", date: "2027-05-15", heavy: false, sport: "run", size: { distanceM: 21_097, climbM: 0 }, from: { distanceM: 5 * M, climbM: 0 } };
  const ride: PlanAim = { name: "Century", date: "2027-07-10", heavy: false, sport: "bike", size: { distanceM: 100 * M, climbM: 0 }, from: { distanceM: 20 * M, climbM: 0 } };
  const full: PlanAim = { name: "Marathon", date: "2027-10-09", heavy: false, sport: "run", size: { distanceM: 42_195, climbM: 0 }, from: { distanceM: 5 * M, climbM: 0 } };
  const squat: PlanAim = { name: "Squat 300", date: "2027-06-12", heavy: true, sport: null, size: null, from: null };
  const sessions = week({ aims: ["distance", "cycling"], days: 5, from: { run: half.from, bike: ride.from }, goals: [{ kind: "run", size: half.size, date: half.date }, { kind: "bike", size: ride.size, date: ride.date }] });
  const g = (list: PlanAim[], test = true): Grow => ({ since: TODAY, test, lifted: null, ...withGoals(list) });
  const p = (list: PlanAim[], test = true) => parseWorkoutPlan({ length: 7, start: TODAY, sessions, grow: g(list, test) })!;
  const far = (plan: ReturnType<typeof p>, type: string) =>
    Array.from({ length: 280 }, (_, i) => addDays(TODAY, i)).flatMap((d) =>
      sessionsOnDate(plan, d).filter((s) => s.slot === "long" && s.workout?.exercises[0].type === type).map((s) => ({ d, m: s.workout!.exercises[0].distanceM! })));

  it("keeps them soonest first, and survives being saved", () => {
    expect(goalsOf(g([ride, half, squat])).map((x) => x.name)).toEqual(["Half", "Squat 300", "Century"]);
    expect(goalsOf(p([ride, half]).grow!).map((x) => x.name)).toEqual(["Half", "Century"]);
    expect(nextGoal(g([ride, half]), "2027-05-16")?.name).toBe("Century");
  });
  it("is lighter before each one, easy after, and then builds again", () => {
    const on = (d: string) => phaseOf(g([half, ride]), d).phase;
    expect([on("2027-05-10"), on("2027-05-15"), on("2027-05-18"), on("2027-07-05"), on("2027-07-11")]).toEqual(["taper", "taper", "recover", "taper", "after"]);
    expect(["build", "easy"]).toContain(on("2027-05-28"));
    expect(sayWeek(g([half, ride]), "2027-05-18")).toContain("get over Half");
    expect(sayWeek(g([half, ride]), "2027-07-05")).toContain("fresh for Century");
  });
  it("builds each sport's long day up to its own goal, and leaves every goal's day free", () => {
    const plan = p([half, ride]);
    const runs = far(plan, "run"), rides = far(plan, "bike");
    expect(Math.max(...runs.filter((x) => x.d < half.date).map((x) => x.m))).toBeGreaterThan(14_000);
    expect(Math.max(...rides.filter((x) => x.d < ride.date).map((x) => x.m))).toBeGreaterThan(70 * M);
    // The ride is light too in the week of the half.
    const before = rides.filter((x) => x.d < "2027-05-01").at(-1)!, during = rides.find((x) => x.d >= "2027-05-08" && x.d < "2027-05-15")!;
    expect(during.m).toBeLessThan(before.m);
    // And no big jump after it: never much past the longest of the last five weeks.
    for (const list of [runs, rides])
      list.forEach((x, i) => {
        if (i > 3 && x.d < ride.date) expect(x.m, x.d).toBeLessThanOrEqual(Math.max(...list.slice(Math.max(0, i - 5), i).map((y) => y.m)) * 1.22);
      });
    expect(sessionsOnDate(plan, half.date)).toEqual([]);
    expect(sessionsOnDate(plan, ride.date)).toEqual([]);
  });
  it("goes on from one goal to a bigger one in the same sport", () => {
    const runs = far(p([half, full]), "run");
    const top = (a: string, b: string) => Math.max(...runs.filter((x) => x.d >= a && x.d < b).map((x) => x.m));
    expect(top("2027-09-01", full.date)).toBeGreaterThan(top(TODAY, half.date) * 1.5);
    expect(readiness(g([half, full]), sessions).map((x) => [x.goal.name, x.late])).toEqual([["Half", false], ["Marathon", false]]);
    expect(readyAgain(g([half, { ...full, date: "2027-06-19" }]), sessions)?.name).toBe("Marathon");
  });
  it("doesn't let a day for lifting slow the running down", () => {
    const both = week({ aims: ["distance", "strength"], days: 5, from: { run: full.from }, goals: [{ kind: "run", size: full.size, date: full.date }] });
    const at = (list: PlanAim[], d: string, slot: string) => {
      const plan = parseWorkoutPlan({ length: 7, start: TODAY, sessions: both, grow: g(list) })!;
      return Array.from({ length: 7 }, (_, i) => sessionsOnDate(plan, addDays(d, i))).flat().filter((s) => s.slot === slot).map((s) => s.workout!.exercises[0]);
    };
    // The week between has the day itself, with nothing else on it.
    for (const d of ["2027-05-31", "2027-06-14", "2027-06-21"]) {
      expect(at([squat, full], d, "long")).toEqual(at([full], d, "long"));
      expect(at([squat, full], d, "lift")[0].sets).toBeLessThanOrEqual(at([full], d, "lift")[0].sets);
    }
    expect(at([squat, full], "2027-06-05", "lift")[0].sets).toBeLessThan(3);
    expect(readiness(g([squat, full]), both)).toEqual(readiness(g([full]), both));
  });
  it("only has heavy sets before the lift, not after it", () => {
    const lifting = week({ aims: ["strength"], days: 3, lifted: "regular" });
    const plan = parseWorkoutPlan({ length: 7, start: TODAY, sessions: lifting, grow: g([squat, full]) })!;
    const reps = (d: string) => sessionsOnDate(plan, d).concat(sessionsOnDate(plan, addDays(d, 1)), sessionsOnDate(plan, addDays(d, 2)))[0].workout!.exercises[0].target!;
    expect(reps("2027-05-17")).toBe(3);
    expect(reps("2027-07-19")).toBeGreaterThan(3);
  });
  it("forgets the ones that are over when it eases back in", () => {
    const eased = easeBack(g([half, full]), sessions, "2027-05-14", "2027-06-21")!;
    expect(goalsOf(eased).map((x) => x.name)).toEqual(["Marathon"]);
  });
  it("still reads a plan saved with one goal", () => {
    expect(goalsOf(parseWorkoutPlan({ length: 7, start: TODAY, sessions, grow: { since: TODAY, test: true, lifted: null, goal: half } })!.grow!)).toHaveLength(1);
  });
});

describe("the test week", () => {
  const grow = (x: Partial<Grow> = {}): Grow => ({ since: TODAY, test: true, lifted: null, goal: null, ...x });
  const names = (a: Partial<Answers>, x: Partial<Grow> = {}) => {
    const plan = parseWorkoutPlan({ length: 7, start: TODAY, sessions: week(a), grow: grow(x) })!;
    return Array.from({ length: 7 }, (_, i) => sessionsOnDate(plan, addDays(TODAY, i))).flat().filter((s) => s.name.startsWith("TEST: "));
  };
  it("tests every sport and lifting in any week that has them, even when the only run is the long one", () => {
    for (const aim of AIMS)
      for (const days of [1, 2, 3, 4, 5, 6, 7]) {
        const s = week({ aims: [aim.key], days });
        const sports = new Set(s.flatMap((x) => (["long", "easy", "hard"].includes(x.slot!) ? (x.workout?.exercises[0].type ?? []) : [])));
        const t = names({ aims: [aim.key], days });
        expect(t.filter((x) => x.workout!.exercises[0].type), `${aim.key} ${days}`).toHaveLength(sports.size);
        expect(t.some((x) => !x.workout!.exercises[0].type)).toBe(s.some((x) => x.slot === "lift"));
      }
  });
  it("is flat and without a pack, whatever the long hike is like", () => {
    const e = names({ aims: ["hiking"], days: 3, from: { hike: { distanceM: 12_000, climbM: 600 } } }).find((x) => x.workout!.exercises[0].type)!.workout!.exercises[0];
    expect([e.type, e.climbM, e.packKg]).toEqual(["hike", null, null]);
  });
  it("can be a one-rep max or something lighter, and counts reps when it's only your body", () => {
    const first = (x: Partial<Grow>, a: Partial<Answers> = {}) => names({ aims: ["strength"], ...a }, x)[0].workout!.exercises[0];
    expect(first({}).target).toBe(5);
    expect(first({ liftTest: "one" }).target).toBe(1);
    expect(first({ liftTest: "ten" }).target).toBe(10);
    const body = names({ aims: ["strength"], gear: "body" })[0];
    expect(body.workout!.exercises.every((e) => e.target === null && e.sets === 1)).toBe(true);
    expect(body.notes).toContain("as many as you can");
  });
});

describe("how it'll go", () => {
  const road = (list: PlanAim[], test = true, a: Partial<Answers> = {}) =>
    roadOf(parseWorkoutPlan({ length: 7, start: TODAY, sessions: week(a), grow: { since: TODAY, test, lifted: null, ...withGoals(list) } })!, "mi");
  const aim = (x: Partial<PlanAim>): PlanAim => ({ name: "Race", date: "2027-05-15", heavy: false, sport: null, size: null, from: null, ...x });
  it("says each stretch once, in order, with no day left out", () => {
    const r = road([aim({}), aim({ name: "Lift", heavy: true, date: "2027-08-14" })]);
    expect(r.map((x) => x.key)).toEqual(["test", "build", "taper", "goal", "recover", "build", "heavy", "taper", "goal"]);
    expect(r.filter((x) => x.key === "goal").map((x) => x.title)).toEqual(["Race", "Lift"]);
    for (let i = 1; i < r.length; i++) expect(r[i].from).toBe(addDays(r[i - 1].to!, 1));
    expect(r[0].lines.every((l) => l.includes("TEST: "))).toBe(true);
    expect(r[0].when).toBe("1 week");
    expect(r.filter((x) => x.key === "taper").map((x) => x.text)).toEqual(["About half as much, so you’re fresh for Race.", "Less lifting, so you’re fresh for Lift. Everything else goes on."]);
  });
  it("goes on without a goal, and has no test when there isn't one", () => {
    const r = road([], false);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ key: "build", to: null, when: null });
  });
});
