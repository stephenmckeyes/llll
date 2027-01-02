// ---------------------------------------------------------------------------
// The workout guide (pure): what someone wants to improve, turned into a week of
// workouts, each already filled in. Everything is a suggestion they can change.
//
// What decides it, in order: every muscle group twice a week when there's room, mostly
// easy cardio with one or two hard days, a lift or two behind any sport, and rest between
// days that use the same muscles. Sources: docs/REPORT-2027-01-02.md.
// ---------------------------------------------------------------------------

import { EASY_PACE, KG_PER_LB, type CardioType, type DistUnit } from "./cardio";
import { newEntryId, type WeightUnit, type WorkoutExercise, type WorkoutPlan as Exercises } from "./entries";
import type { SkillKey } from "./levels";
import { longDays, type Goal, type Size } from "./mission";
import { DAY_NAMES } from "./plan-text";
import { AREAS, matchLift, type Area, type ScoredSet } from "./strength";
import { tidy, tidyClimb, type Slot } from "./workout-growth";
import { MAX_SESSIONS, sessionName, type Body, type Kind, type Session } from "./workout-plan";

// ---- What to improve ---------------------------------------------------------------

export type AimKey = SkillKey | "fitness" | "fat" | "strength" | "muscular" | "power" | "aerobic" | "anaerobic";
export type Aim = {
  key: AimKey;
  name: string;
  emoji: string;
  /** Something you do outside, or a part of fitness on its own. */
  group: "sport" | "broad";
  sport: CardioType | null;
  /** What a week needs, most important first. */
  slots: Slot[];
};
export const AIMS: Aim[] = [
  { key: "hiking", name: "Hiking", emoji: "🥾", group: "sport", sport: "hike", slots: ["long", "lift", "easy", "hard", "easy", "lift", "easy"] },
  { key: "climbing", name: "Climbing", emoji: "🧗", group: "sport", sport: null, slots: ["climb", "climb", "lift", "easy", "climb", "mobility"] },
  { key: "distance", name: "Distance running", emoji: "🏃", group: "sport", sport: "run", slots: ["long", "easy", "hard", "easy", "lift", "easy", "lift"] },
  { key: "ultra", name: "Ultra running", emoji: "⛰️", group: "sport", sport: "run", slots: ["long", "easy", "hard", "easy", "lift", "easy", "easy"] },
  { key: "middle", name: "Middle-distance running", emoji: "⏱️", group: "sport", sport: "run", slots: ["hard", "easy", "long", "lift", "sprint", "easy", "lift"] },
  { key: "sprint", name: "Sprinting", emoji: "💨", group: "sport", sport: "run", slots: ["sprint", "lift", "easy", "sprint", "lift", "easy"] },
  { key: "cycling", name: "Cycling", emoji: "🚴", group: "sport", sport: "bike", slots: ["long", "hard", "easy", "lift", "easy", "easy"] },
  { key: "swimming", name: "Swimming", emoji: "🏊", group: "sport", sport: "swim", slots: ["long", "hard", "easy", "lift", "easy", "lift"] },
  { key: "skiing", name: "Cross-country skiing", emoji: "⛷️", group: "sport", sport: "ski", slots: ["long", "hard", "lift", "easy", "easy", "lift"] },
  { key: "fitness", name: "Overall fitness", emoji: "🌲", group: "broad", sport: null, slots: ["lift", "easy", "lift", "hard", "long", "mobility"] },
  { key: "fat", name: "Lose fat", emoji: "⚖️", group: "broad", sport: null, slots: ["lift", "easy", "lift", "hard", "easy", "long"] },
  { key: "strength", name: "Strength", emoji: "🏋️", group: "broad", sport: null, slots: ["lift", "lift", "lift", "easy", "lift", "hard"] },
  { key: "muscular", name: "Muscular endurance", emoji: "🔁", group: "broad", sport: null, slots: ["lift", "lift", "easy", "lift", "hard", "lift"] },
  { key: "power", name: "Power", emoji: "⚡", group: "broad", sport: null, slots: ["lift", "sprint", "lift", "easy", "lift", "sprint"] },
  { key: "aerobic", name: "Aerobic endurance", emoji: "🫁", group: "broad", sport: null, slots: ["long", "easy", "hard", "easy", "lift", "easy"] },
  { key: "anaerobic", name: "Anaerobic endurance", emoji: "🔥", group: "broad", sport: null, slots: ["hard", "easy", "lift", "sprint", "easy", "lift"] },
];
export const aimFor = (key: AimKey): Aim => AIMS.find((a) => a.key === key)!;
/** What a goal says to improve, to start the guide with. */
export function aimsOfGoal(g: Goal): AimKey[] {
  switch (g.kind) {
    case "hike": return ["hiking"];
    case "run": return [g.size && g.size.distanceM > 43_000 ? "ultra" : g.size && g.size.distanceM <= 400 ? "sprint" : g.size && g.size.distanceM < 2000 ? "middle" : "distance"];
    case "bike": return ["cycling"];
    case "swim": return ["swimming"];
    case "ski": return ["skiing"];
    case "climb": return ["climbing"];
    case "triathlon": return ["swimming", "cycling", "distance"];
    case "strength": return ["strength"];
    default: return ["fitness"];
  }
}
/** More than this and no week has room for all of it. */
export const MAX_AIMS = 3;

export const SPLITS = [
  { key: "any", name: "No preference" },
  { key: "whole", name: "Whole body" },
  { key: "halves", name: "Upper and lower" },
  { key: "ppl", name: "Push, pull, legs" },
] as const;
export type Split = (typeof SPLITS)[number]["key"];
export const LIFTED = [
  { key: "new", name: "New to it" },
  { key: "some", name: "On and off" },
  { key: "regular", name: "Most weeks" },
] as const;
export type Lifted = (typeof LIFTED)[number]["key"];
export const GEAR = [
  { key: "gym", name: "A gym" },
  { key: "dumbbells", name: "Dumbbells" },
  { key: "body", name: "Just my body" },
] as const;
export type Gear = (typeof GEAR)[number]["key"];

export type Answers = {
  aims: AimKey[];
  split: Split;
  lifted: Lifted;
  gear: Gear;
  /** The cardio they'd do, when no sport says so. */
  cardio: CardioType;
  /** Their longest lately, by sport. */
  from: Partial<Record<CardioType, Size | null>>;
  goals: Array<Goal & { date: string }>;
  /** Workout days a week, workouts on one of them (1.5 = two on some), and how long each. */
  days: number;
  perDay: number;
  minutes: number;
};
type Wanted = { slot: Slot; sport: CardioType | null };

const CARDIO_SLOTS: Slot[] = ["long", "easy", "hard"];
const HARD_SLOTS: Slot[] = ["hard", "sprint"];

/** Which workouts the week has, before they're on a day. */
export function slotsFor(a: Pick<Answers, "aims" | "cardio" | "days" | "perDay"> & Partial<Pick<Answers, "split">>): Wanted[] {
  const n = Math.min(14, Math.round(a.days * a.perDay));
  const aims = a.aims.map(aimFor);
  const main = aims.find((x) => x.sport)?.sport ?? a.cardio;
  const out: Wanted[] = [];
  const count = (test: (w: Wanted) => boolean) => out.filter(test).length;
  const sameAs = (w: Wanted) => (x: Wanted) => x.slot === w.slot && x.sport === w.sport;
  // Two hard days a week is where studies stop finding more in it; a third only in a full week.
  const maxHard = n <= 5 ? 2 : 3;
  const lists = aims.map((aim) => {
    const need = new Map<string, number>();
    return aim.slots.map((slot) => {
      const sport = slot === "sprint" ? "run" : CARDIO_SLOTS.includes(slot) ? (aim.sport ?? main) : null;
      const key = `${slot} ${sport}`;
      need.set(key, (need.get(key) ?? 0) + 1);
      return { slot, sport, nth: need.get(key)! };
    });
  });
  // Each aim in turn gets its next most important thing that isn't there yet.
  for (let more = true; more && out.length < n; ) {
    more = false;
    for (const list of lists) {
      while (list.length && out.length < n) {
        const w = list.shift()!;
        if (count(sameAs(w)) >= w.nth) continue;
        if (HARD_SLOTS.includes(w.slot) && count((x) => HARD_SLOTS.includes(x.slot)) >= maxHard) continue;
        if (w.slot === "long" && count((x) => x.slot === "long") >= 2) continue;
        // Once a day is plenty of the same thing.
        if (count(sameAs(w)) >= a.days) continue;
        out.push({ slot: w.slot, sport: w.sport });
        more = true;
        break;
      }
    }
  }
  // Room left: easy days, and one for mobility. Neither costs any recovery.
  while (out.length < n) {
    const w: Wanted = count((x) => x.slot === "mobility") < 1 ? { slot: "mobility", sport: null } : { slot: "easy", sport: main };
    if (count(sameAs(w)) >= a.days) break;
    out.push(w);
  }
  // A split they picked needs its days: lifting takes an easy one's place, as long as there is one.
  const need = a.split === "ppl" ? 3 : a.split === "halves" ? 2 : 0;
  while (out.length >= need && count((x) => x.slot === "lift") > 0 && count((x) => x.slot === "lift") < need) {
    const at = out.findLastIndex((x) => x.slot === "easy" || x.slot === "mobility");
    if (at < 0) break;
    out[at] = { slot: "lift", sport: null };
  }
  return out;
}

export const hasLifting = (w: Wanted[]) => w.some((x) => x.slot === "lift");

/** What each lifting day trains. Fewer days than the split needs: whole body, so nothing waits two weeks. */
export function bodiesFor(split: Split, lifts: number): Body[] {
  const kind = split === "any" ? (lifts >= 4 ? "halves" : "whole") : split === "ppl" && lifts < 3 ? "whole" : split === "halves" && lifts < 2 ? "whole" : split;
  const cycle: Body[] = kind === "whole" ? ["all"] : kind === "halves" ? ["upper", "lower"] : ["push", "pull", "lower"];
  return Array.from({ length: lifts }, (_, i) => cycle[i % cycle.length]);
}

// ---- What's in each -----------------------------------------------------------------

/** `easier` = what someone new to it does instead in a gym, `start` = without one. Null = nothing good for it. */
type Move = { gym: string; dumbbells: string; body: string | null; easier?: string; start?: string | null; sec?: number };
const MOVES = {
  squat: { gym: "Squat", dumbbells: "Goblet squat", body: "Bodyweight squat", easier: "Goblet squat" },
  squat2: { gym: "Front squat", dumbbells: "Dumbbell split squat", body: "Step-up", easier: "Leg press" },
  hinge: { gym: "Deadlift", dumbbells: "Dumbbell Romanian deadlift", body: "Single-leg glute bridge", easier: "Romanian deadlift" },
  hinge2: { gym: "Romanian deadlift", dumbbells: "Dumbbell Romanian deadlift", body: "Single-leg glute bridge" },
  single: { gym: "Dumbbell lunge", dumbbells: "Dumbbell lunge", body: "Reverse lunge" },
  calf: { gym: "Calf raise", dumbbells: "Calf raise", body: "Calf raise" },
  push: { gym: "Bench press", dumbbells: "Dumbbell bench press", body: "Push-up", easier: "Dumbbell bench press" },
  push2: { gym: "Incline bench press", dumbbells: "Incline dumbbell bench press", body: "Close-grip push-up", easier: "Push-up" },
  press: { gym: "Overhead press", dumbbells: "Dumbbell shoulder press", body: "Pike push-up", easier: "Dumbbell shoulder press" },
  row: { gym: "Barbell row", dumbbells: "Dumbbell row", body: "Inverted row", easier: "Dumbbell row" },
  pullup: { gym: "Pull-up", dumbbells: "Pull-up", body: "Pull-up", easier: "Lat pulldown", start: "Inverted row" },
  raise: { gym: "Dumbbell lateral raise", dumbbells: "Dumbbell lateral raise", body: null },
  curl: { gym: "Barbell curl", dumbbells: "Dumbbell curl", body: null, easier: "Dumbbell curl" },
  triceps: { gym: "Lying triceps extension", dumbbells: "Lying triceps extension", body: "Bench dip" },
  core: { gym: "Hanging leg raise", dumbbells: "Plank", body: "Plank", easier: "Plank", sec: 40 },
  core2: { gym: "Side plank", dumbbells: "Side plank", body: "Side plank", sec: 30 },
  jump: { gym: "Power clean", dumbbells: "Jump squat", body: "Jump squat", easier: "Box jump" },
  throw: { gym: "Push press", dumbbells: "Dumbbell push press", body: "Explosive push-up", easier: "Medicine ball throw" },
} satisfies Record<string, Move>;
type MoveKey = keyof typeof MOVES;
/** Most important first: a short workout has the first few. Two of each, so the week isn't the same day twice. */
const RECIPES: Record<Body, [MoveKey[], MoveKey[]]> = {
  all: [["squat", "push", "row", "hinge2", "core", "raise"], ["hinge", "press", "pullup", "single", "core2", "push2"]],
  upper: [["push", "row", "press", "pullup", "curl", "triceps"], ["press", "pullup", "push2", "row", "raise", "curl"]],
  lower: [["squat", "hinge2", "single", "core", "calf"], ["hinge", "squat2", "single", "core2", "calf"]],
  push: [["push", "press", "push2", "triceps", "raise"], ["press", "push2", "push", "raise", "triceps"]],
  pull: [["pullup", "row", "curl", "core"], ["row", "pullup", "curl", "core2"]],
};
/** Held for a time, not counted. */
const HELD = ["Plank", "Side plank"];
const FAST: MoveKey[] = ["jump", "throw"];
/** The big ones get the long rests. */
const BIG: MoveKey[] = ["squat", "squat2", "hinge", "push", "press", "row", "pullup"];

type Style = "strength" | "power" | "muscular" | "size" | "sport";
const styleOf = (aims: AimKey[]): Style =>
  aims.includes("power") || aims.includes("sprint")
    ? "power"
    : aims.includes("strength")
      ? "strength"
      : aims.includes("muscular")
        ? "muscular"
        : aims.some((k) => aimFor(k).group === "sport")
          ? "sport"
          : "size";
type Dose = { sets: number; reps: number; rest: number };
/** [the big ones, the others] */
const DOSE: Record<Style, [Dose, Dose]> = {
  strength: [{ sets: 3, reps: 5, rest: 180 }, { sets: 3, reps: 8, rest: 90 }],
  power: [{ sets: 3, reps: 5, rest: 180 }, { sets: 2, reps: 8, rest: 90 }],
  muscular: [{ sets: 3, reps: 15, rest: 60 }, { sets: 3, reps: 15, rest: 60 }],
  size: [{ sets: 3, reps: 8, rest: 120 }, { sets: 3, reps: 10, rest: 60 }],
  sport: [{ sets: 3, reps: 6, rest: 150 }, { sets: 2, reps: 10, rest: 60 }],
};
const FAST_DOSE: Dose = { sets: 4, reps: 3, rest: 120 };

/** What they've lifted before, as a weight for this many reps with two left over. */
export function weightFor(name: string, reps: number, known: ScoredSet[], unit: WeightUnit): number | null {
  const l = matchLift(name);
  if (!l || l.load === "body") return null;
  const one = Math.max(0, ...known.filter((s) => s.lift.key === l.key && s.set.kg && s.set.reps <= 10).map((s) => (s.set.reps === 1 ? s.set.kg! : s.set.kg! * (1 + s.set.reps / 30))));
  if (one === 0) return null;
  const kg = one / (1 + (reps + 2) / 30);
  const plate = l.load === "each" ? (unit === "lb" ? 5 : 2) : unit === "lb" ? 5 : 2.5;
  return Math.max(plate, Math.floor(kg / (unit === "lb" ? KG_PER_LB : 1) / plate) * plate);
}

type Units = { unit: WeightUnit; distUnit: DistUnit };
const wrap = (u: Units, exercises: WorkoutExercise[]): Exercises => ({ unit: u.unit, distUnit: u.distUnit, exercises });

export function liftingFor(body: Body, nth: number, a: Pick<Answers, "aims" | "lifted" | "gear" | "minutes">, known: ScoredSet[], u: Units): Exercises {
  const style = styleOf(a.aims);
  const beginner = a.lifted === "new";
  const fast: MoveKey[] = style !== "power" || body === "pull" ? [] : body === "upper" || body === "push" ? ["throw"] : ["jump"];
  const keys = [...fast, ...RECIPES[body][nth % 2]];
  const out: WorkoutExercise[] = [];
  // About 5 minutes to warm up, 40 seconds a set, and the rests.
  let left = (a.minutes - 5) * 60;
  for (const key of keys) {
    const move: Move = MOVES[key];
    const name = (beginner && (a.gear === "gym" ? move.easier : move.start)) || move[a.gear];
    if (!name || out.some((e) => e.name === name)) continue;
    const dose = FAST.includes(key) ? FAST_DOSE : DOSE[style][BIG.includes(key) ? 0 : 1];
    const held = HELD.includes(name);
    // New to it: fewer sets, and more reps of something lighter.
    const sets = beginner ? 2 : a.lifted === "regular" && BIG.includes(key) && a.minutes >= 60 ? dose.sets + 1 : dose.sets;
    const reps = beginner && !FAST.includes(key) ? Math.max(10, dose.reps) : dose.reps;
    const rest = beginner ? Math.min(90, dose.rest) : held ? 45 : dose.rest;
    const takes = sets * (40 + rest);
    if (out.length >= 3 && takes > left) continue;
    left -= takes;
    out.push({
      id: newEntryId("x"),
      name,
      sets,
      target: held ? (move.sec ?? 30) : reps,
      measure: held ? "seconds" : "reps",
      weight: held ? null : weightFor(name, reps, known, u.unit),
      restSec: rest,
    });
  }
  return wrap(u, out);
}

const DO: Record<CardioType, string> = { run: "Run", hike: "Hike", bike: "Ride", swim: "Swim", ski: "Ski" };
const NAMES: Record<CardioType, { long: string; easy: string; hard: string }> = {
  run: { long: "Long run", easy: "Easy run", hard: "Intervals" },
  hike: { long: "Long hike", easy: "Easy walk", hard: "Hard uphill" },
  bike: { long: "Long ride", easy: "Easy ride", hard: "Hard intervals on the bike" },
  swim: { long: "Long swim", easy: "Easy swim", hard: "Fast swim repeats" },
  ski: { long: "Long ski", easy: "Easy ski", hard: "Hard ski intervals" },
};
/** Minutes a km takes someone ordinary, to guess how long a distance is. */
const five = (n: number) => Math.round(n / 5) * 5;
const between = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function cardioFor(w: Wanted, a: Answers, u: Units, today: string): { name: string; minutes: number; notes: string; workout: Exercises } {
  const sport = w.sport ?? "run";
  const longest = a.from[sport] ?? null;
  // They were asked about a sport they picked; for the rest, how new they are to lifting is the best guess.
  const fresh = !longest && (a.lifted === "new" || a.aims.some((k) => aimFor(k).sport === sport));
  const startShort = fresh && (sport === "run" || sport === "swim");
  // About how long they can keep going. Every other day stays under it.
  const longMin = longest ? (longest.distanceM / 1000) * EASY_PACE[sport] + longest.climbM / 10 : startShort ? 30 : null;
  const beginner = fresh || (sport === "run" && longMin !== null && longMin < 40);
  const easyMin = Math.min(between(a.minutes, 20, 60), longMin ? Math.max(15, five(longMin * 0.8)) : 60);
  const walkToo = startShort && sport === "run" ? "Walk whenever you need to. " : "";
  const one = (x: Partial<WorkoutExercise>, name = DO[sport]): WorkoutExercise => ({
    id: newEntryId("x"), name, sets: 1, target: null, measure: "reps", weight: null, restSec: 0, type: sport, distanceM: null, climbM: null, packKg: null, ...x,
  });
  if (w.slot === "sprint")
    return {
      name: "Sprints",
      minutes: between(a.minutes, 30, 45),
      notes: "Warm up for 10 minutes first. Almost as fast as you can, and rest until you’re fresh: speed is the point, not being tired.",
      workout: wrap(u, [beginner ? one({ sets: 6, timeSec: 10, restSec: 120 }, "Hill sprint") : one({ sets: 6, distanceM: 60, distIn: "m", restSec: 180 }, "Sprint")]),
    };
  if (w.slot === "hard") {
    const middle = a.aims.includes("middle"), anaerobic = a.aims.includes("anaerobic");
    const set: Partial<WorkoutExercise> =
      sport === "swim"
        ? { sets: beginner ? 6 : 10, distanceM: 50, distIn: "m", restSec: 45 }
        : sport === "run" && (middle || anaerobic)
          ? middle && !beginner
            ? { sets: 5, distanceM: 400, distIn: "m", restSec: 150 }
            : { sets: beginner ? 4 : 6, distanceM: 200, distIn: "m", restSec: 150 }
          : beginner
            ? { sets: 6, timeSec: 60, restSec: 120 }
            : { sets: 4, timeSec: 240, restSec: 180 };
    return {
      name: NAMES[sport].hard,
      minutes: between(a.minutes, 30, 60),
      notes: "Warm up for 10 minutes first. Hard enough that you can only say a few words at a time.",
      workout: wrap(u, [one(set, sport === "run" ? "Fast run" : `Fast ${DO[sport].toLowerCase()}`)]),
    };
  }
  if (w.slot === "easy")
    return {
      name: NAMES[sport].easy,
      minutes: easyMin,
      notes: `${walkToo}Easy enough to talk in full sentences.`,
      workout: wrap(u, [one({ timeSec: easyMin * 60 }, sport === "hike" ? "Walk" : DO[sport])]),
    };
  const from = a.from[sport] ?? null;
  const goal = a.goals.filter((g) => g.kind === sport && g.size).sort((x, y) => x.date.localeCompare(y.date))[0];
  const first = goal?.size ? longDays(sport, goal.size, from, today, goal.date)[0] : from;
  const notes = sport === "swim" ? "Rest at the wall as often as you like. Never swim alone in open water." : `${walkToo}Slow enough to talk the whole time.`;
  if (!first) {
    const minutes = startShort ? 30 : between(five(a.minutes * 1.5), 30, 120);
    return { name: NAMES[sport].long, minutes, notes, workout: wrap(u, [one({ timeSec: minutes * 60 })]) };
  }
  const distanceM = tidy(first.distanceM, sport, u.distUnit);
  return {
    name: NAMES[sport].long,
    minutes: between(five((distanceM / 1000) * EASY_PACE[sport] + first.climbM / 10), 20, 600),
    notes,
    workout: wrap(u, [one({ distanceM, climbM: sport !== "swim" && sport !== "ski" ? tidyClimb(first.climbM, u.distUnit) : null })]),
  };
}

/** How hard a set should be. Strength grows about the same with a few reps left or none; muscle grows
 *  a little more close to the end (Robinson 2024), and people guess what's left best on later sets
 *  (Halperin 2021). So the last set is the hard one. docs/REPORT-2027-01-02.md. */
export const EFFORT = "Early sets: stop with two or three reps left in you. Last set of each exercise: go until you have one left. Stop when your form goes.";
export const EFFORT_NEW = "Stop each set with two or three reps left in you while you learn the moves. Once they feel easy to repeat, take the last set closer.";

const KIND: Record<Slot, Kind> = { long: "easy", easy: "easy", hard: "hard", sprint: "hard", lift: "strength", climb: "strength", mobility: "balance" };
const BODY_NAME: Record<Body, string> = { all: "Whole body", upper: "Upper body", lower: "Legs", push: "Push", pull: "Pull" };

/** The whole week, filled in and on its days. */
export function planWeek(a: Answers, known: ScoredSet[], u: Units, today: string): Session[] {
  const wanted = slotsFor(a);
  const bodies = bodiesFor(a.split, wanted.filter((w) => w.slot === "lift").length);
  const seen: Partial<Record<Body, number>> = {};
  let lifts = 0;
  const sessions = wanted.map((w): Session => {
    const base = { id: newEntryId("x").replace(/[^a-z0-9]/g, "").slice(0, 20), kind: KIND[w.slot], body: "all" as Body, slot: w.slot, time: null, days: [0] };
    if (w.slot === "lift") {
      const body = bodies[lifts++];
      const nth = seen[body] ?? 0;
      seen[body] = nth + 1;
      return { ...base, body, name: BODY_NAME[body], minutes: between(a.minutes, 20, 120), notes: a.lifted === "new" ? EFFORT_NEW : EFFORT, workout: liftingFor(body, nth, a, known, u) };
    }
    if (w.slot === "climb")
      return { ...base, body: "upper", name: "Climb", minutes: between(a.minutes, 45, 120), notes: "Mostly just below your limit, and a few tries at it while you’re fresh.", workout: null };
    if (w.slot === "mobility") return { ...base, name: "Mobility", minutes: 15, notes: "Hips, ankles, shoulders and back. Stand on one leg while you’re at it.", workout: null };
    return { ...base, ...cardioFor(w, a, u, today) };
  });
  return placed(sessions, a.days).slice(0, MAX_SESSIONS);
}

// ---- Which day -------------------------------------------------------------------------

export type RestNote = { text: string; cost: number };
const LEGS: Body[] = ["all", "lower"];
const UPPER: Body[] = ["all", "upper", "push", "pull"];
const isClimb = (s: Session) => s.slot === "climb" || (s.kind === "strength" && /\bclimb/i.test(s.name));
const isLift = (s: Session) => s.kind === "strength" && !isClimb(s);
const isHard = (s: Session) => s.kind === "hard";
const isLong = (s: Session) => s.slot === "long";
function sharesMuscles(a: Session, b: Session): boolean {
  if (!isLift(a) || !isLift(b)) return false;
  if (a.body === "all" || b.body === "all" || a.body === b.body) return true;
  return (a.body === "upper" && UPPER.includes(b.body)) || (b.body === "upper" && UPPER.includes(a.body));
}

/** What's worth knowing about a week's order, the most important first. Never a rule: studies
 *  find days in a row cost less than people think, so these say what it will feel like. */
export function restNotes(sessions: Session[], power = false): RestNote[] {
  const on = (d: number) => sessions.filter((s) => s.days.includes((d + 7) % 7));
  const out: RestNote[] = [];
  const add = (cost: number, text: string) => out.some((n) => n.text === text) || out.push({ cost, text });
  for (let d = 0; d < 7; d++) {
    const now = on(d), next = on(d + 1);
    const then = `${DAY_NAMES[d]} and ${DAY_NAMES[(d + 1) % 7]}`;
    for (const a of now)
      for (const b of next) {
        if (sharesMuscles(a, b)) add(4, `${then} train the same muscles. A day between them helps.`);
        else if (isClimb(a) && isClimb(b)) add(4, `Climbing ${then}: fingers and elbows do better with a day between.`);
        else if ((isClimb(a) && isLift(b) && UPPER.includes(b.body)) || (isClimb(b) && isLift(a) && UPPER.includes(a.body)))
          add(2, `${then} both tire your arms and back.`);
        if (isLift(a) && LEGS.includes(a.body) && (isHard(b) || isLong(b)))
          add(a.body === "lower" ? 3 : 2, `${sessionName(b)} comes the day after legs, so it will feel harder than it should.`);
        if ((isHard(a) || isLong(a)) && (isHard(b) || isLong(b))) add(3, `${sessionName(a)} and ${sessionName(b)} are back to back. An easy day between them helps.`);
      }
    for (const a of now)
      for (const b of now)
        if (a !== b && isLift(a) && isHard(b) && (LEGS.includes(a.body) || power))
          add(1.5, `On ${DAY_NAMES[d]}, do ${sessionName(b)} first, or leave three hours between it and lifting.`);
  }
  if (Array.from({ length: 7 }, (_, d) => on(d)).every((l) => l.some((s) => s.kind !== "balance" && s.slot !== "easy")))
    add(5, "There’s no easy day or day off. Most people need one to get stronger from the rest.");
  if (new Set(sessions.filter((s) => isHard(s)).flatMap((s) => s.days)).size > 3) add(4, "More than three hard cardio days a week. Mostly easy works better for most people.");
  return out.sort((x, y) => y.cost - x.cost);
}

/** The same kind of thing twice in one day, and worse, the very same. */
const twice = (sessions: Session[]) => {
  const again = (said: string[]) => said.length - new Set(said).size;
  return again(sessions.map((s) => `${s.days[0]} ${s.slot}`)) * 3 + again(sessions.map((s) => `${s.days[0]} ${s.slot} ${s.body} ${s.name}`)) * 6;
};
/** How good an order is: the notes, and long days on the weekend when people have time. */
const badness = (sessions: Session[]) =>
  restNotes(sessions).reduce((a, n) => a + n.cost, 0) +
  twice(sessions) +
  sessions.filter((s) => isLong(s)).reduce((a, s) => a + (s.days[0] === 5 ? 0 : s.days[0] === 6 ? 0.4 : 1.6), 0);

const SPREAD: Record<number, number[]> = { 1: [5], 2: [1, 5], 3: [1, 3, 5], 4: [0, 2, 3, 5], 5: [0, 1, 2, 3, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

/** One for each day in the order that leaves the most rest, then any second ones where they cost least. */
function placed(sessions: Session[], days: number): Session[] {
  const on = SPREAD[between(days, 1, 7)];
  const first = sessions.slice(0, on.length);
  let best = first.map((s, i) => ({ ...s, days: [on[i]] }));
  let least = badness(best);
  // At most 5,040 orders, and equal workouts are only tried once.
  const kindOfIt = (s: Session) => `${s.slot} ${s.body} ${s.name}`;
  const go = (left: Session[], done: Session[]) => {
    if (least === 0) return;
    if (left.length === 0) {
      const b = badness(done);
      if (b < least) [best, least] = [done, b];
      return;
    }
    const here = new Set<string>();
    left.forEach((s, i) => {
      if (here.has(kindOfIt(s))) return;
      here.add(kindOfIt(s));
      go([...left.slice(0, i), ...left.slice(i + 1)], [...done, { ...s, days: [on[done.length]] }]);
    });
  };
  go(first, []);
  for (const s of sessions.slice(on.length)) {
    const options = on
      .filter((d) => best.filter((x) => x.days[0] === d).length < 2)
      .map((d) => {
        const week = [...best, { ...s, days: [d] }];
        return { week, b: badness(week) };
      });
    best = options.sort((x, y) => x.b - y.b)[0]?.week ?? best;
  }
  // With two a day, trade days for as long as a trade makes it better.
  for (let better = sessions.length > on.length; better; ) {
    better = false;
    least = badness(best);
    for (let i = 0; i < best.length; i++)
      for (let j = i + 1; j < best.length; j++) {
        const week = best.map((s, k) => (k === i ? { ...s, days: best[j].days } : k === j ? { ...s, days: best[i].days } : s));
        const b = badness(week);
        if (b < least) [best, least, better] = [week, b, true];
      }
  }
  return best.sort((a, b) => a.days[0] - b.days[0]);
}

/** Moved to another day. What was there goes where this one was, when a day holds one. */
export function moveTo(sessions: Session[], id: string, day: number, perDay: number): Session[] {
  const s = sessions.find((x) => x.id === id);
  if (!s || s.days[0] === day) return sessions;
  const there = sessions.filter((x) => x.days[0] === day);
  const swap = there.length >= perDay ? there[there.length - 1].id : null;
  return sessions
    .map((x) => (x.id === id ? { ...x, days: [day] } : x.id === swap ? { ...x, days: s.days } : x))
    .sort((a, b) => a.days[0] - b.days[0]);
}

// ---- Does it cover everything ------------------------------------------------------------

const OTHERS: Record<string, Area[]> = {
  "bodyweight squat": ["front-legs"], "step-up": ["front-legs", "back-legs"], "leg press": ["front-legs"], "reverse lunge": ["front-legs", "back-legs"],
  "single-leg glute bridge": ["back-legs"], "close-grip push-up": ["chest", "arms"], "pike push-up": ["shoulders"], "lat pulldown": ["back", "arms"],
  "bench dip": ["arms"], plank: ["core"], "side plank": ["core"], "jump squat": ["front-legs"], "box jump": ["front-legs"],
  "dumbbell push press": ["shoulders"], "explosive push-up": ["chest"], "medicine ball throw": ["shoulders"],
};
/** On how many days a week each part of the body is trained, counting help from other lifts. */
export function coverage(sessions: Session[]): Array<{ key: Area; name: string; days: number }> {
  return AREAS.map(({ key, name }) => ({
    key,
    name,
    days: new Set(
      sessions
        .filter((s) =>
          (s.workout?.exercises ?? []).some((e) => {
            if (e.type) return false;
            const l = matchLift(e.name);
            return l ? l.main.includes(key) || l.part.includes(key) : (OTHERS[e.name.trim().toLowerCase()] ?? []).includes(key);
          })
        )
        .flatMap((s) => s.days)
    ).size,
  }));
}

/** One line for under the week. Null when they don't lift in it. */
export function sayCoverage(sessions: Session[]): string | null {
  const all = coverage(sessions);
  if (!sessions.some((s) => isLift(s) && s.workout)) return null;
  const list = (l: typeof all) => l.map((a) => a.name.toLowerCase()).join(", ");
  const none = all.filter((a) => a.days === 0), once = all.filter((a) => a.days === 1);
  if (none.length) return `Nothing in it trains your ${list(none)}.`;
  if (once.length === all.length) return "Trains your whole body once a week. Twice is better when you have the time.";
  if (once.length) return `Trains your whole body, with ${list(once)} once a week and the rest at least twice.`;
  return "Trains your whole body at least twice a week.";
}

// ---- Keeping the weights right ------------------------------------------------------------

export type NewWeight = { name: string; from: number | null; to: number };
/** The plan with what they can lift now, and what that changes. Only ever up, or where it was empty.
 *  `added` = what the weeks have put on top so far, which becomes part of each weight. */
export function withWeights(
  sessions: Session[],
  known: ScoredSet[],
  added: (e: WorkoutExercise, body: string, unit: WeightUnit) => number = () => 0
): { sessions: Session[]; changes: NewWeight[] } {
  const changes: NewWeight[] = [];
  const next = sessions.map((s) => {
    const w = s.workout;
    if (!w) return s;
    return {
      ...s,
      workout: {
        ...w,
        exercises: w.exercises.map((e) => {
          if (e.type || e.measure !== "reps" || !e.target) return e;
          const to = weightFor(e.name, e.target, known, w.unit);
          const now = e.weight === null ? null : e.weight + added(e, s.body, w.unit);
          if (to === null || (now !== null && to <= now)) return { ...e, weight: now };
          if (!changes.some((c) => c.name === e.name)) changes.push({ name: e.name, from: now, to });
          return { ...e, weight: to };
        }),
      },
    };
  });
  return { sessions: next, changes };
}

/** A workout they already wrote goes in the plan as it is, in place of the first one like it. */
export function putTheirs(sessions: Session[], theirs: Exercises, name: string): Session[] {
  const lifts = theirs.exercises.some((e) => !e.type);
  const at = sessions.findIndex((s) => (lifts ? isLift(s) : s.workout?.exercises.some((e) => e.type === theirs.exercises[0]?.type)));
  return at < 0 ? sessions : sessions.map((s, i) => (i === at ? { ...s, name: name.trim().slice(0, 60) || s.name, workout: theirs, notes: "" } : s));
}
