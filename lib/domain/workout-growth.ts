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
import { addDays, daysBetween, falls, longDays, readyOn, type LongDay } from "./mission";

const size = z.object({ distanceM: z.number().min(0).max(1_000_000), climbM: z.number().min(0).max(20_000) });
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const growSchema = z.object({
  /** The Monday of its first week. */
  since: ymd,
  /** The first week measures where they are. */
  test: z.boolean(),
  /** When the weights were last set to what they can lift, so they grow from there. */
  lifted: ymd.nullable().default(null),
  /** The Monday it started building again after a break (`easeBack`). */
  back: ymd.nullish(),
  goal: z
    .object({
      name: z.string().max(120),
      date: ymd,
      /** Lifting goals end with heavier, shorter sets. */
      heavy: z.boolean(),
      /** What the long day grows toward, and from. */
      sport: z.enum(CARDIO_TYPES).nullable(),
      size: size.nullable(),
      from: size.nullable(),
    })
    .nullable(),
});
export type Grow = z.infer<typeof growSchema>;

export const SLOTS = ["long", "easy", "hard", "sprint", "lift", "climb", "mobility"] as const;
export type Slot = (typeof SLOTS)[number];

export type Phase = "test" | "build" | "easy" | "taper" | "after";
/** A week is 7 days from `since`, whatever day it is now. */
export function phaseOf(g: Grow, date: string): { week: number; phase: Phase; /** Building weeks behind it. */ built: number; /** Share of the usual amount. */ share: number } {
  const week = Math.max(0, Math.floor(daysBetween(g.since, date) / 7));
  const w = Math.max(0, week - (g.test ? 1 : 0));
  const built = w - Math.floor(w / 4);
  if (g.goal) {
    const left = daysBetween(date, g.goal.date);
    if (left < 0) return { week, phase: "after", built: 0, share: 1 };
    // Two lighter weeks after a long build, one after a short one: about 40 to 60% less.
    const long = daysBetween(g.since, g.goal.date) >= 70;
    if (left <= 7) return { week, phase: "taper", built, share: 0.5 };
    if (long && left <= 14) return { week, phase: "taper", built, share: 0.7 };
  }
  if (g.test && week === 0) return { week, phase: "test", built: 0, share: 1 };
  return w % 4 === 3 ? { week, phase: "easy", built, share: 0.65 } : { week, phase: "build", built, share: 1 };
}

/** The first Monday with a week in front of it: what's left of this one is a start, not a week. */
export function firstMonday(today: string): string {
  const day = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(today, day <= 1 ? -day : 7 - day);
}

/** The first week of the climb toward a distance: the test week only measures. */
const climbStart = (g: Grow) => g.back ?? addDays(g.since, g.test ? 7 : 0);
const climb = (g: Grow, s: { days: number[] }) =>
  g.goal?.size && g.goal.sport ? longDays(g.goal.sport, g.goal.size, g.goal.from, addDays(climbStart(g), s.days[0] ?? 0), g.goal.date) : [];

/** This long with nothing done, and the plan has gone on without them. */
export const AWAY_DAYS = 14;
/**
 * Back after a break: as many weeks back as were missed, to the start of a block of four,
 * and building again from there. Null when there's been no break, or too little time left
 * before the day for it to matter.
 */
export function easeBack(g: Grow, sessions: { slot: Slot | null; days: number[] }[], lastDone: string | null, today: string): Grow | null {
  const last = lastDone !== null && lastDone >= g.since ? lastDone : null;
  const at = [last ?? g.since, g.back ?? g.since].sort()[1];
  if (daysBetween(at, today) < AWAY_DAYS) return null;
  if (g.goal && daysBetween(today, g.goal.date) <= 14) return null;
  const monday = firstMonday(today);
  // Never got going: the same plan, from its first day.
  if (last === null) return { ...g, since: monday, lifted: null, back: undefined };
  const missed = Math.floor(daysBetween(last, today) / 7);
  const block = Math.floor(Math.max(0, Math.floor(daysBetween(g.since, at) / 7) - (g.test ? 1 : 0) - missed) / 4) * 4;
  const since = addDays(monday, -7 * block);
  const long = sessions.find((s) => s.slot === "long");
  const before = long ? climb(g, long).filter((d) => d.date <= addDays(at, -7 * missed)) : [];
  const from = before.reduce<LongDay | null>((a, b) => (a && a.distanceM >= b.distanceM ? a : b), null);
  return {
    ...g,
    since,
    test: false,
    back: monday,
    lifted: g.lifted && addDays(g.lifted, daysBetween(g.since, since)),
    goal: g.goal && { ...g.goal, from: from ? { distanceM: from.distanceM, climbM: from.climbM } : g.goal.from },
  };
}
/** Is there still time to get there, and if not, when would they be ready? */
export function readyAgain(g: Grow, sessions: { slot: Slot | null; days: number[] }[]): string | null {
  const long = sessions.find((s) => s.slot === "long");
  if (!long || !g.goal?.size || !g.goal.sport || !falls(climb(g, long))) return null;
  return readyOn(g.goal.sport, g.goal.size, g.goal.from, addDays(climbStart(g), long.days[0] ?? 0));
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
  if (phase === "taper") return `${n}: lighter, so you’re fresh for ${g.goal!.name}.`;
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
export const TEST_LIFTS = "Test: warm up, then find the heaviest 5 you can do with good form, with one left in you. Log it, and your levels and next weights come from it.";
export const TEST_PACE = "Test: warm up for 10 minutes, then go as fast as you can keep steady.";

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
  if (p.phase === "after" || !s.workout) return s;
  const { workout } = s;
  const first = workout.exercises.find((e) => e.type);
  if (p.phase === "test") {
    if (tests.lift) {
      const main = workout.exercises.filter((e) => !e.type && e.measure === "reps").slice(0, 3);
      if (main.length) return { ...s, name: "Test lifts", notes: TEST_LIFTS, workout: { ...workout, exercises: main.map((e) => ({ ...e, sets: 3, target: 5, withNext: undefined, restSec: 180 })) } };
    }
    if (tests.cardio && first?.type) {
      const m = TEST[first.type];
      return { ...s, name: TIMED[first.type], notes: TEST_PACE, workout: { ...workout, exercises: [{ ...first, sets: 1, restSec: 0, distanceM: m, timeSec: undefined, distIn: m === 400 ? "m" : undefined }] } };
    }
    return s;
  }
  const goal = g.goal;
  // Climbing toward a distance has its own shape: lib/domain/mission.ts.
  let longM: number | null = null;
  let climbM: number | null = null;
  let at: LongDay | undefined;
  if (s.slot === "long" && goal?.sport && first?.type === goal.sport) {
    at = climb(g, s).filter((d) => d.date <= date).at(-1);
    if (at) {
      longM = tidy(at.distanceM, goal.sport, workout.distUnit);
      climbM = tidyClimb(at.climbM, workout.distUnit);
    }
  }
  const heavy = Boolean(goal?.heavy) && daysBetween(date, goal!.date) <= HEAVY_WEEKS * 7;
  const exercises = workout.exercises.map((e) =>
    e.type
      ? { ...cardio(e, s.slot, p, longM, workout.distUnit), ...(climbM !== null ? { climbM } : {}) }
      : lift(e, workout.unit, forLegs(e, s.body), lifting, heavy)
  );
  const before = first && (first.distanceM ?? first.timeSec) ? ((first.distanceM ?? first.timeSec) as number) * first.sets : null;
  const now = exercises.find((e) => e.type);
  const after = now && (now.distanceM ?? now.timeSec) ? ((now.distanceM ?? now.timeSec) as number) * now.sets : null;
  // Its longest one comes two weeks before, when the rest already gets lighter.
  const phase = at && !at.easy ? "build" : p.phase;
  const why = phase === "easy" ? "An easier week on purpose, so you recover." : phase === "taper" ? "Lighter on purpose, so you arrive fresh." : "";
  return {
    ...s,
    minutes: five(before && after ? s.minutes * Math.min(4, after / before) : s.minutes * (p.phase === "build" ? 1 : Math.max(0.6, p.share))),
    notes: [why, s.notes].filter(Boolean).join(" "),
    workout: { ...workout, exercises },
  };
}
