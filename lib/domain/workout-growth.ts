// ---------------------------------------------------------------------------
// How a workout plan changes with time, when someone says it may: a little more each
// week, an easier week every fourth, a test week first if they want one, and a lighter
// last stretch before the day they're aiming for. Nothing is stored per week: a date
// gives its week, and the week gives the workout. Pure + tested.
//
// Kept this plain on purpose. ACSM's 2026 review of 137 reviews found elaborate
// periodization made no consistent difference for most adults; turning up, adding a
// little and recovering did. Sources: docs/REPORT-2027-01-02.md.
// ---------------------------------------------------------------------------

import { z } from "zod";

import { CARDIO_TYPES, M_PER_FT, M_PER_MI, type CardioType } from "./cardio";
import type { WorkoutExercise, WorkoutPlan as Exercises } from "./entries";
import { addDays, daysBetween, falls, longDays, readyOn, type LongDay, type Size } from "./mission";
import { matchLift } from "./strength";

const size = z.object({ distanceM: z.number().min(0).max(1_000_000), climbM: z.number().min(0).max(20_000) });
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const MAX_GOALS = 4;
const aim = z.object({
  /** Its goal page, once it has one. */
  id: z.uuid().nullish(),
  name: z.string().max(120),
  date: ymd,
  /** Lifting goals end with heavier, shorter sets. */
  heavy: z.boolean(),
  /** What the long day grows toward, and from. */
  sport: z.enum(CARDIO_TYPES).nullable(),
  size: size.nullable(),
  from: size.nullable(),
});
export type PlanAim = z.infer<typeof aim>;
/** How lifting is tested: the heaviest 5, the heaviest 1, or about 10 with something lighter. */
export const LIFT_TESTS = ["five", "one", "ten"] as const;
export type LiftTest = (typeof LIFT_TESTS)[number];
export const growSchema = z.object({
  /** The Monday of its first week. */
  since: ymd,
  /** The first week measures where they are. */
  test: z.boolean(),
  /** When the weights were last set to what they can lift, so they grow from there. */
  lifted: ymd.nullable().default(null),
  /** The Monday it started building again after a break (`easeBack`). */
  back: ymd.nullish(),
  goal: aim.nullable(),
  /** The other ones, when they're training for more than one thing. */
  more: z.array(aim).max(MAX_GOALS - 1).optional(),
  liftTest: z.enum(LIFT_TESTS).optional(),
});
export type Grow = z.infer<typeof growSchema>;
type Goals = Pick<Grow, "goal" | "more">;

/** All of what it's for, the soonest first. */
export const goalsOf = (g: Goals): PlanAim[] => [g.goal, ...(g.more ?? [])].flatMap((x) => x ?? []).sort((a, b) => a.date.localeCompare(b.date));
/** The way a list of goals is kept. */
export const withGoals = (list: PlanAim[]): { goal: PlanAim | null; more?: PlanAim[] } => {
  const [goal = null, ...more] = goalsOf({ goal: null, more: list });
  return more.length ? { goal, more } : { goal };
};
/** The one it's getting ready for on a date. */
export const nextGoal = (g: Goals, date: string): PlanAim | null => goalsOf(g).find((x) => x.date >= date) ?? null;

export const SLOTS = ["long", "easy", "hard", "sprint", "lift", "climb", "mobility"] as const;
export type Slot = (typeof SLOTS)[number];

export type Phase = "test" | "build" | "easy" | "taper" | "recover" | "after";
/** A week is 7 days from `since`, whatever day it is now. */
export function phaseOf(g: Grow, date: string): { week: number; phase: Phase; /** Building weeks behind it. */ built: number; /** Share of the usual amount. */ share: number } {
  const week = Math.max(0, Math.floor(daysBetween(g.since, date) / 7));
  const w = Math.max(0, week - (g.test ? 1 : 0));
  const built = w - Math.floor(w / 4);
  const goals = goalsOf(g);
  if (goals.length) {
    const i = goals.findIndex((x) => x.date >= date);
    if (i < 0) return { week, phase: "after", built: 0, share: 1 };
    const left = daysBetween(date, goals[i].date);
    const before = goals[i - 1]?.date;
    // Two lighter weeks after a long build, one after a short one: about 40 to 60% less.
    const long = daysBetween(before ?? g.since, goals[i].date) >= 70;
    if (left <= 7) return { week, phase: "taper", built, share: 0.5 };
    if (long && left <= 14) return { week, phase: "taper", built, share: 0.7 };
    // Getting over one before building to the next.
    if (before && daysBetween(before, date) <= 7) return { week, phase: "recover", built, share: 0.5 };
  }
  if (g.test && week === 0) return { week, phase: "test", built: 0, share: 1 };
  return w % 4 === 3 ? { week, phase: "easy", built, share: 0.65 } : { week, phase: "build", built, share: 1 };
}

/** A day for lifting only lightens the lifting: the running goes on toward its own days. */
const distances = (g: Grow): Grow | null => {
  const list = goalsOf(g).filter((x) => !x.heavy);
  return list.length ? { ...g, more: undefined, ...withGoals(list) } : null;
};
function cardioPhase(g: Grow, date: string): ReturnType<typeof phaseOf> {
  const own = distances(g);
  return phaseOf(own && nextGoal(own, date) ? own : g, date);
}

/** The first Monday with a week in front of it: what's left of this one is a start, not a week. */
export function firstMonday(today: string): string {
  const day = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(today, day <= 1 ? -day : 7 - day);
}

/** The first week of the climb toward a distance: the test week only measures. */
const climbStart = (g: Grow) => g.back ?? addDays(g.since, g.test ? 7 : 0);
type LongSession = { slot: Slot | null; days: number[]; workout?: Exercises | null };
const sportOf = (g: Grow, s: LongSession): CardioType | null => s.workout?.exercises.find((e) => e.type)?.type ?? g.goal?.sport ?? null;
type Leg = { goal: PlanAim; size: Size; sport: CardioType; from: Size | null; first: string; days: LongDay[]; /** Weeks it waits while another goal is close. */ waits: number };
/** The way up to each goal of that sport, one after the other. */
function legsOf(g: Grow, s: LongSession): Leg[] {
  const sport = sportOf(g, s);
  const out: Leg[] = [];
  let start = climbStart(g);
  let reached: Size | null = null;
  for (const goal of goalsOf(g)) {
    if (!goal.size || goal.sport === null || goal.sport !== sport) continue;
    const first = addDays(start, s.days[0] ?? 0);
    const from: Size | null = reached && reached.distanceM > (goal.from?.distanceM ?? 0) ? reached : goal.from;
    // Lighter for another goal: it waits those weeks and picks up where it was. Climbing on behind
    // them would end in one big jump.
    const weeks: Array<{ date: string; light: number | null }> = [];
    for (let date = first; date < goal.date && weeks.length < 110; date = addDays(date, 7)) {
      const p = cardioPhase(g, date);
      const other = p.phase === "recover" || (p.phase === "taper" && nextGoal(distances(g)!, date)?.date !== goal.date);
      weeks.push({ date, light: other ? p.share : null });
    }
    const waits = weeks.filter((w) => w.light !== null).length;
    const up = longDays(goal.sport, goal.size, from, first, addDays(goal.date, -7 * waits));
    let n = 0;
    const days = weeks.flatMap((w): LongDay[] => {
      const at = w.light === null ? up[n++] : (up[n - 1] ?? up[0]);
      if (!at) return [];
      const k = w.light ?? 1;
      return [{ ...at, date: w.date, easy: at.easy || w.light !== null, share: at.share * k, distanceM: at.distanceM * k, climbM: at.climbM * k }];
    });
    out.push({ goal, size: goal.size, sport: goal.sport, from, first, days, waits });
    // What they'd be back to after a week off.
    reached = { distanceM: goal.size.distanceM * 0.6, climbM: goal.size.climbM * 0.6 };
    const monday = addDays(firstMonday(addDays(goal.date, 1)), 7);
    if (monday > start) start = monday;
  }
  return out;
}
const climb = (g: Grow, s: LongSession): Array<LongDay & { goal: PlanAim }> => legsOf(g, s).flatMap((l) => l.days.map((d) => ({ ...d, goal: l.goal })));

/** This long with nothing done, and the plan has gone on without them. */
export const AWAY_DAYS = 14;
/**
 * Back after a break: as many weeks back as were missed, to the start of a block of four,
 * and building again from there. Null when there's been no break, or too little time left
 * before the day for it to matter.
 */
export function easeBack(g: Grow, sessions: LongSession[], lastDone: string | null, today: string): Grow | null {
  const last = lastDone !== null && lastDone >= g.since ? lastDone : null;
  const at = [last ?? g.since, g.back ?? g.since].sort()[1];
  if (daysBetween(at, today) < AWAY_DAYS) return null;
  const ahead = goalsOf(g).filter((x) => x.date >= today);
  if (g.goal && (!ahead[0] || daysBetween(today, ahead[0].date) <= 14)) return null;
  const monday = firstMonday(today);
  // Never got going: the same plan, from its first day.
  if (last === null) return { ...g, since: monday, lifted: null, back: undefined };
  const missed = Math.floor(daysBetween(last, today) / 7);
  const block = Math.floor(Math.max(0, Math.floor(daysBetween(g.since, at) / 7) - (g.test ? 1 : 0) - missed) / 4) * 4;
  const since = addDays(monday, -7 * block);
  const goals = ahead.map((goal): PlanAim => {
    const long = sessions.find((s) => s.slot === "long" && sportOf(g, s) === goal.sport);
    const before: LongDay[] = long ? climb(g, long).filter((d) => d.date <= addDays(at, -7 * missed)) : [];
    const from = before.reduce<LongDay | null>((a, b) => (a && a.distanceM >= b.distanceM ? a : b), null);
    return { ...goal, from: from ? { distanceM: from.distanceM, climbM: from.climbM } : goal.from };
  });
  return {
    ...g,
    since,
    test: false,
    back: monday,
    lifted: g.lifted && addDays(g.lifted, daysBetween(g.since, since)),
    more: undefined,
    ...withGoals(goals),
  };
}
/** When they'd be ready for each goal with a distance, and whether that's later than its day. */
export const readiness = (g: Grow, sessions: LongSession[]): Array<{ goal: PlanAim; on: string; late: boolean }> =>
  CARDIO_TYPES.flatMap((sport) => {
    const long = sessions.find((s) => s.slot === "long" && sportOf(g, s) === sport);
    return long ? legsOf(g, long).map((l) => ({ goal: l.goal, on: addDays(readyOn(l.sport, l.size, l.from, l.first), 7 * l.waits), late: falls(l.days) })) : [];
  });
/** The first one that's too soon, and when they'd be ready for it. */
export function readyAgain(g: Grow, sessions: LongSession[]): { name: string; on: string } | null {
  const late = readiness(g, sessions).filter((x) => x.late).sort((a, b) => a.goal.date.localeCompare(b.goal.date))[0];
  return late ? { name: late.goal.name, on: late.on } : null;
}

/** "Week 3: a little more than last week". Null once its day is past. */
export function sayWeek(g: Grow, today: string): string | null {
  const { week, phase, built } = phaseOf(g, today);
  const n = `Week ${week + 1}`;
  if (today < g.since) return "Your first full week starts Monday.";
  if (g.back && phase !== "after" && today < addDays(g.back, 7)) return today < g.back ? "Easy until Monday, then it builds again." : "Back at it, a step below where you were.";
  if (phase === "after") return null;
  if (phase === "test") return `${n}: find out where you are.`;
  if (phase === "easy") return `${n}: an easier one, so you recover.`;
  if (phase === "taper") return `${n}: lighter, so you’re fresh for ${nextGoal(g, today)!.name}.`;
  if (phase === "recover") return `${n}: light, to get over ${goalsOf(g).findLast((x) => x.date < today)!.name}. Then it builds again.`;
  return built === 0 ? `${n}: getting started.` : `${n}: a little more than before.`;
}

type Session = { slot: Slot | null; kind: string; body: string; minutes: number; notes: string; name: string; days: number[]; workout: Exercises | null };

const five = (n: number) => Math.max(5, Math.round(n / 5) * 5);
const atLeastOne = (n: number) => Math.max(1, Math.round(n));
/** How far past its start an easy day, and a long one without a goal, may grow. */
const EASY_CAP = 1.5;
const LONG_CAP = 2;
const HEAVY_WEEKS = 6;

/** How long the test is, in metres. */
const TEST: Record<CardioType, number> = { run: 2414, hike: 3219, bike: 8047, swim: 400, ski: 5000 };
/** Five is the default: in studies it predicts a one-rep max best (Reynolds 2006), without the nerves of a true one. */
export const LIFT_TEST: Record<LiftTest, { name: string; about: string; sets: number; target: number; restSec: number; notes: string }> = {
  five: {
    name: "Heaviest 5",
    about: "Best for most people. It says almost exactly what your one-rep max is, without lifting one.",
    sets: 3, target: 5, restSec: 180,
    notes: "Warm up, then add weight each set until you find the heaviest 5 you can do with good form.",
  },
  one: {
    name: "One-rep max",
    about: "For people who have lifted heavy for a while and want the real number. Have someone spot you.",
    sets: 3, target: 1, restSec: 240,
    notes: "Warm up with 5, then 3, then 2, adding weight. Then one at a time until the next would break your form. Have someone spot you on squats and bench.",
  },
  ten: {
    name: "About 10, lighter",
    about: "Easiest on you, and good if the moves are new. A little less exact.",
    sets: 2, target: 10, restSec: 120,
    notes: "Warm up, then find a weight you can lift about 10 times, stopping when you could do only one or two more.",
  },
};
const JUST_BODY = /body ?weight|push-?up|step-?up|glute bridge|sit-?up|burpee|pistol/i;
const LOG_IT = "Log it: your levels and next weights come from it.";
const TEST_BODY = "For moves with just your body, do as many as you can with good form.";
export const TEST_PACE = `Warm up for 10 minutes, then go as fast as you can keep steady the whole way. ${LOG_IT.replace("next weights", "pace")}`;

/** A distance someone would set out to do: half miles or half kilometers, and pool lengths for a swim.
 *  Shorter runs go by tenths: from 3 miles, half a mile more is a 17% jump, and runs more than 10% past
 *  the longest of the last month are where injuries go up (docs/REPORT-2027-01-02.md). */
export function tidy(m: number, type: CardioType, u: Exercises["distUnit"]): number {
  const fine = type === "run" && m < 16_000;
  const step = type === "swim" ? (u === "mi" ? 50 * 0.9144 : 50) : m < 2000 ? 50 : u === "mi" ? M_PER_MI / (fine ? 10 : 2) : fine ? 100 : 500;
  return Math.max(1, Math.round(m / step)) * step;
}
export const tidyClimb = (m: number, u: Exercises["distUnit"]): number | null =>
  m < 30 ? null : u === "mi" ? Math.round(m / M_PER_FT / 50) * 50 * M_PER_FT : Math.round(m / 10) * 10;
/** What a timed effort is called. */
const TIMED: Record<CardioType, string> = { run: "Timed run", hike: "Timed walk", bike: "Timed ride", swim: "Timed swim", ski: "Timed ski" };

/** Legs take bigger steps. */
const forLegs = (e: WorkoutExercise, body: string) => body === "lower" || /squat|deadlift|thrust|lunge/i.test(e.name);
/** What the building weeks have put on top of a weight by now. */
const addedBy = (built: number, unit: Exercises["unit"], legs: boolean) => Math.min(8, Math.floor(built / 3)) * (unit === "lb" ? 5 : 2.5) * (legs ? 2 : 1);
const liftPhase = (g: Grow, p: ReturnType<typeof phaseOf>) => (g.lifted ? { ...p, built: Math.max(0, p.built - phaseOf({ ...g, goal: null }, g.lifted).built) } : p);
/** What an exercise's weight has grown by on a date. */
export const addedOn = (g: Grow, date: string) => (e: WorkoutExercise, body: string, unit: Exercises["unit"]): number =>
  addedBy(liftPhase(g, phaseOf(g, date)).built, unit, forLegs(e, body));

function lift(e: WorkoutExercise, unit: Exercises["unit"], legs: boolean, p: ReturnType<typeof phaseOf>, heavy: boolean): WorkoutExercise {
  const sets = p.phase === "build" ? e.sets : atLeastOne(e.sets * p.share);
  if (e.measure !== "reps" || e.target === null) return { ...e, sets };
  // One more rep each building week, then a little more weight and back to the start.
  const step = e.target <= 15 ? p.built % 3 : 0;
  const more = addedBy(p.built, unit, legs);
  const plain = { ...e, sets, target: e.target + (p.phase === "build" ? step : 0), weight: e.weight === null ? null : e.weight + more };
  if (!heavy || e.target > 8) return plain;
  const plate = unit === "lb" ? 5 : 2.5;
  return { ...plain, target: 3, weight: plain.weight === null ? null : Math.floor((plain.weight * 1.05) / plate) * plate, restSec: Math.max(e.restSec, 180) };
}

function cardio(e: WorkoutExercise, slot: Slot | null, p: ReturnType<typeof phaseOf>, longM: number | null, u: Exercises["distUnit"]): WorkoutExercise {
  if (slot === "long" && longM !== null) return { ...e, distanceM: longM };
  // Repeats: more of them, never faster or longer.
  if (e.sets > 1) return { ...e, sets: atLeastOne((e.sets + Math.min(4, Math.floor(p.built / 2))) * p.share) };
  const grown = (slot === "long" ? Math.min(LONG_CAP, 1.1 ** p.built) : Math.min(EASY_CAP, 1.06 ** p.built)) * p.share;
  return {
    ...e,
    ...(e.timeSec ? { timeSec: five((e.timeSec / 60) * grown) * 60 } : {}),
    ...(e.distanceM ? { distanceM: grown === 1 ? e.distanceM : tidy(e.distanceM * grown, e.type ?? "run", u) } : {}),
  };
}

/** One workout the way it is on a date. `tests` = which workout is the test that week. */
export function onDate<S extends Session>(s: S, g: Grow, date: string, tests: { lift: boolean; cardio: boolean }): S {
  const p = phaseOf(g, date);
  const lifting = liftPhase(g, p);
  const own = cardioPhase(g, date);
  if (p.phase === "after" || !s.workout) return s;
  const { workout } = s;
  const first = workout.exercises.find((e) => e.type);
  if (p.phase === "test") {
    if (tests.lift) {
      const main = workout.exercises.filter((e) => !e.type && e.measure === "reps").slice(0, 3);
      const how = LIFT_TEST[g.liftTest ?? "five"];
      const justBody = main.filter((e) => e.weight === null && (matchLift(e.name) ? matchLift(e.name)!.load === "body" : JUST_BODY.test(e.name)));
      if (main.length)
        return {
          ...s,
          name: "TEST: Lifts",
          notes: [justBody.length < main.length ? how.notes : "", justBody.length ? TEST_BODY : "", LOG_IT].filter(Boolean).join(" "),
          workout: {
            ...workout,
            exercises: main.map((e) => ({
              ...e,
              ...(justBody.includes(e) ? { sets: 1, target: null, restSec: 180 } : { sets: how.sets, target: how.target, restSec: how.restSec, weight: how.target === 5 ? e.weight : null }),
              withNext: undefined,
            })),
          },
        };
    }
    if (tests.cardio && first?.type) {
      const m = TEST[first.type];
      return { ...s, name: `TEST: ${TIMED[first.type]}`, minutes: Math.max(20, Math.min(60, s.minutes)), notes: TEST_PACE, workout: { ...workout, exercises: [{ ...first, sets: 1, restSec: 0, distanceM: m, climbM: null, packKg: null, timeSec: undefined, distIn: m === 400 ? "m" : undefined }] } };
    }
    return s;
  }
  // Climbing toward a distance has its own shape: lib/domain/mission.ts.
  let longM: number | null = null;
  let climbM: number | null = null;
  let at: (LongDay & { goal: PlanAim }) | undefined;
  if (s.slot === "long" && first?.type) {
    at = climb(g, s).filter((d) => d.date <= date).at(-1);
    if (at) {
      // Its own goal is over: it stays what it was, and lighter when everything is.
      const k = at.goal.date < date && own.phase !== "build" ? own.share : 1;
      longM = tidy(at.distanceM * k, first.type, workout.distUnit);
      climbM = tidyClimb(at.climbM * k, workout.distUnit);
    }
  }
  const heavy = goalsOf(g).some((x) => x.heavy && x.date >= date && daysBetween(date, x.date) <= HEAVY_WEEKS * 7);
  const exercises = workout.exercises.map((e) =>
    e.type
      ? { ...cardio(e, s.slot, own, longM, workout.distUnit), ...(climbM !== null ? { climbM } : {}) }
      : lift(e, workout.unit, forLegs(e, s.body), lifting, heavy)
  );
  const before = first && (first.distanceM ?? first.timeSec) ? ((first.distanceM ?? first.timeSec) as number) * first.sets : null;
  const now = exercises.find((e) => e.type);
  const after = now && (now.distanceM ?? now.timeSec) ? ((now.distanceM ?? now.timeSec) as number) * now.sets : null;
  // Its longest one comes two weeks before, when the rest already gets lighter.
  const week = first ? own : p;
  const phase = at && !at.easy ? "build" : week.phase;
  const why = phase === "easy" ? "An easier week on purpose, so you recover." : phase === "taper" ? "Lighter on purpose, so you arrive fresh." : phase === "recover" ? "Light on purpose, so you recover." : "";
  return {
    ...s,
    minutes: five(before && after ? s.minutes * Math.min(4, after / before) : s.minutes * (week.phase === "build" ? 1 : Math.max(0.6, week.share))),
    notes: [why, s.notes].filter(Boolean).join(" "),
    workout: { ...workout, exercises },
  };
}
