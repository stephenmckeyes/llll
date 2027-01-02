// ---------------------------------------------------------------------------
// A workout plan: what someone does over a week, or over a cycle of any length, and
// one 1–99 level for how much of the health benefit of exercise it covers. Only
// that: a powerlifter's or an ultra runner's plan can be right for their goal and
// score low here. Sources and weights are in docs/LEVELS.md. Pure + tested.
// ---------------------------------------------------------------------------

import { z } from "zod";

import { LIMITS, formatTarget, planDistUnit, workoutPlanSchema, type WorkoutPlan as Exercises } from "./entries";
import { CARDIO_TYPES } from "./cardio";
import { SLOTS, goalsOf, growSchema, onDate, phaseOf } from "./workout-growth";
import type { Rhythm } from "@/lib/validators/rhythm";

export const KINDS = [
  { key: "easy", name: "Easy cardio", emoji: "🚶", about: "You could hold a conversation: walking, easy cycling, hiking" },
  { key: "hard", name: "Hard cardio", emoji: "🏃", about: "Only a few words at a time: running, intervals, fast swimming" },
  { key: "strength", name: "Lifting", emoji: "🏋️", about: "Weights, machines, or your own body" },
  { key: "balance", name: "Balance and mobility", emoji: "🧘", about: "Yoga, stretching, balance work" },
] as const;
export type Kind = (typeof KINDS)[number]["key"];
export const kindOf = (key: Kind) => KINDS.find((k) => k.key === key)!;

export const BODY = [
  { key: "all", name: "Whole body" },
  { key: "upper", name: "Upper body" },
  { key: "lower", name: "Legs" },
  { key: "push", name: "Push" },
  { key: "pull", name: "Pull" },
] as const;
export type Body = (typeof BODY)[number]["key"];

export const MAX_LENGTH = 28;
export const MAX_SESSIONS = 40;

const sessionSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,20}$/),
  kind: z.enum(["easy", "hard", "strength", "balance"]),
  name: z.string().trim().max(60),
  minutes: z.number().int().min(5).max(600),
  /** For lifting. */
  body: z.enum(["all", "upper", "lower", "push", "pull"]),
  /** What it is in the week, when the guide made it: it grows and rests by that. */
  slot: z.enum(SLOTS).nullable().default(null),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  notes: z.string().trim().max(1000),
  /** Its exercises, the way a workout activity has them. */
  workout: workoutPlanSchema.nullable().default(null),
  /** 0 = the first day (Monday in a week). */
  days: z.array(z.number().int().min(0).max(MAX_LENGTH - 1)).min(1).max(MAX_LENGTH),
});
const planSchema = z.object({
  /** 7 = a week, starting Monday. */
  length: z.number().int().min(2).max(MAX_LENGTH),
  /** The date of a first day. */
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sessions: z.array(sessionSchema).min(1).max(MAX_SESSIONS),
  /** They said it may change a little every week (workout-growth.ts). */
  grow: growSchema.nullable().default(null),
});
export type WorkoutPlan = z.infer<typeof planSchema>;
export type Session = WorkoutPlan["sessions"][number];

/** Null when it isn't one, or when nothing is left on a day the cycle has. */
export function parseWorkoutPlan(v: unknown): WorkoutPlan | null {
  const r = planSchema.safeParse(v);
  if (!r.success) return null;
  const sessions = r.data.sessions
    .map((s) => ({ ...s, days: [...new Set(s.days)].filter((d) => d < r.data.length).sort((a, b) => a - b) }))
    .filter((s) => s.days.length > 0);
  return sessions.length ? { ...r.data, sessions } : null;
}

export const sessionName = (s: Pick<Session, "name" | "kind">) => s.name || kindOf(s.kind).name;

/** "Squat 3 × 10 @ 60 kg", one per exercise. The second half of a superset starts with "+". */
export const exerciseLines = (w: Exercises | null): string[] =>
  (w?.exercises ?? []).map((e, i, all) =>
    `${all[i - 1]?.withNext ? "+ " : ""}${e.name} ${formatTarget(e, w!.unit, planDistUnit(w!))}`.trim()
  );

// ---- On the calendar -------------------------------------------------------------

const DAY_MS = 86_400_000;
const at = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);

/** Which day of the plan a date is. */
export const planDay = (plan: Pick<WorkoutPlan, "length" | "start">, date: string): number => {
  const n = Math.round((at(date) - at(plan.start)) / DAY_MS) % plan.length;
  return n < 0 ? n + plan.length : n;
};

/** The Monday on or before a date. */
export const mondayOf = (date: string): string => {
  const back = (new Date(at(date)).getUTCDay() + 6) % 7;
  return new Date(at(date) - back * DAY_MS).toISOString().slice(0, 10);
};

/** A day's sessions, earliest first and the ones without a time last. */
export const sessionsOn = (plan: WorkoutPlan, day: number): Session[] =>
  plan.sessions.filter((s) => s.days.includes(day)).sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));

/** A date's sessions the way they are that week. */
export function sessionsOnDate(plan: WorkoutPlan, date: string): Session[] {
  const day = planDay(plan, date);
  const list = sessionsOn(plan, day);
  const g = plan.grow;
  if (!g) return list;
  // The day it was all for.
  if (goalsOf(g).some((x) => x.date === date)) return [];
  if (phaseOf(g, date).phase !== "test") return list.map((s) => onDate(s, g, date, { lift: false, cardio: false }));
  // The first lifting day, and the first day of each sport: not the long one, unless it's all there is.
  const from = Math.max(0, Math.round((at(date) - at(g.since)) / DAY_MS) - day);
  const first = (test: (s: Session) => boolean) =>
    Array.from({ length: 7 }, (_, i) => i + from).flatMap((d) => sessionsOn(plan, d).filter(test).map((s) => `${s.id} ${d}`))[0];
  const lift = first((s) => s.kind === "strength" && s.slot !== "climb");
  const sport = (s: Session) => s.workout?.exercises.find((e) => e.type)?.type ?? null;
  const cardio = new Set(
    CARDIO_TYPES.map((k) => first((s) => s.slot === "hard" && sport(s) === k) ?? first((s) => s.slot === "easy" && sport(s) === k) ?? first((s) => s.slot === "long" && sport(s) === k))
  );
  return list.map((s) => onDate(s, g, date, { lift: `${s.id} ${day}` === lift, cardio: cardio.has(`${s.id} ${day}`) }));
}

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Which dates the one activity is on. */
export function planRhythm(plan: WorkoutPlan): Rhythm {
  const days = [...new Set(plan.sessions.flatMap((s) => s.days))].sort((a, b) => a - b);
  if (days.length === plan.length) return { type: "daily" };
  if (plan.length === 7) return { type: "weekdays", days: days.map((d) => WEEKDAYS[d]) };
  return { type: "cycle", length: plan.length, on: days };
}

/** What the activity says on one date: that day's name, what to do, when, and the workout that Complete opens. */
export function planOn(plan: WorkoutPlan, date: string): {
  name: string;
  notes: string | null;
  planned_on: string | null;
  planned_time: string | null;
  planned_end_time: string | null;
  workout: Exercises | null;
} | null {
  const list = sessionsOnDate(plan, date);
  if (list.length === 0) return null;
  const notes = list
    .map((s) =>
      [`${list.length > 1 ? `${sessionName(s)}, ` : ""}${s.minutes} min`, ...exerciseLines(s.workout), s.notes].filter(Boolean).join("\n")
    )
    .join("\n\n");
  const lifts = list.flatMap((s) => s.workout ?? []);
  const start = list[0].time;
  const end = start && Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) + list[0].minutes;
  return {
    name: list.map(sessionName).join(" + ").slice(0, 120),
    notes: notes.slice(0, 2000),
    planned_on: start ? date : null,
    planned_time: start,
    // Past midnight has no end on this day.
    planned_end_time: end && end < 1440 ? `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}` : null,
    workout: lifts.length
      ? { ...lifts[0], exercises: lifts.flatMap((w) => w.exercises).slice(0, LIMITS.exercises) }
      : null,
  };
}

// ---- The level -------------------------------------------------------------------

export type Part = {
  key: "cardio" | "strength" | "hard" | "balance";
  name: string;
  /** What the plan has, per week. */
  yours: string;
  goal: string;
  /** 0–1 of the benefit. */
  score: number;
  /** What to add, when something's missing. */
  add: string | null;
};
export type WorkoutScore = { level: number; parts: Part[]; /** Biggest gain first. */ fixes: Part[] };

const WEIGHT = { cardio: 50, strength: 30, hard: 10, balance: 10 };
/** Share of the benefit by minutes a week, hard minutes counting double: most of it comes early. */
const CARDIO: Array<[number, number]> = [[0, 0], [60, 0.55], [150, 0.85], [300, 1]];
/** Puts someone who's active enough but never lifts at about 50, like an average diet in Nutrition. */
const CURVE = 0.75;
export const HARD_GOAL = 30;
/** Past this, studies can't say more lifting adds anything for health. */
export const STRENGTH_ENOUGH = 140;

function cardioShare(minutes: number): number {
  for (let i = 1; i < CARDIO.length; i++) {
    const [x0, y0] = CARDIO[i - 1], [x1, y1] = CARDIO[i];
    if (minutes <= x1) return y0 + ((minutes - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 1;
}

/** Minutes and days in an average week. `done` = the share of it that really happens. */
export function perWeek(plan: WorkoutPlan, done = 1) {
  const week = (7 / plan.length) * done;
  const minutes = (kind: Kind) => plan.sessions.filter((s) => s.kind === kind).reduce((a, s) => a + s.minutes * s.days.length, 0) * week;
  const days = (test: (s: Session) => boolean) => new Set(plan.sessions.filter(test).flatMap((s) => s.days)).size * week;
  const lifts = (...bodies: Body[]) => days((s) => s.kind === "strength" && bodies.includes(s.body));
  return {
    easy: minutes("easy"),
    hard: minutes("hard"),
    strength: minutes("strength"),
    // A push day and a pull day make one day for the upper body.
    upper: lifts("all", "upper") + (lifts("push") + lifts("pull")) / 2,
    lower: lifts("all", "lower"),
    balance: days((s) => s.kind === "balance"),
  };
}

const n1 = (x: number) => String(Math.round(x * 10) / 10);
const times = (x: number) => `${n1(x)} ${Math.round(x * 10) === 10 ? "day" : "days"}`;

/** Fewer marked days than this say nothing yet. */
export const MIN_MARKED = 3;
/** The plan's level as it's really done, or as planned until there's enough to go on. */
export const workoutLevel = ({ plan, done }: { plan: WorkoutPlan | null; done: { done: number; marked: number } }): number | null =>
  plan && scoreWorkouts(plan, done.marked >= MIN_MARKED ? done.done / done.marked : 1).level;

export function scoreWorkouts(plan: WorkoutPlan, done = 1): WorkoutScore {
  const w = perWeek(plan, done);
  const cardio = w.easy + 2 * w.hard;
  const two = (days: number) => Math.min(1, days / 2);
  const strength = Math.min(1, w.strength / 30) * ((two(w.upper) + two(w.lower)) / 2);
  const parts: Part[] = [
    {
      key: "cardio",
      name: "Cardio",
      yours: `${Math.round(cardio)} min a week`,
      goal: "300 min, hard ones count double",
      score: cardioShare(cardio),
      add: cardio < 300 ? `${Math.ceil((300 - cardio) / 5) * 5} more easy minutes a week, or half that hard` : null,
    },
    {
      key: "strength",
      name: "Lifting",
      yours: w.upper === w.lower ? `${times(w.upper)} a week` : `${n1(w.upper)} upper, ${n1(w.lower)} legs a week`,
      goal: "2 days for upper body and legs",
      score: strength,
      add:
        w.upper < 2 && w.lower < 2
          ? `whole-body strength on ${w.upper < 1 && w.lower < 1 ? "2 days" : "one more day"}`
          : w.lower < 2
            ? "more leg days, up to 2"
            : w.upper < 2
              ? "more upper-body days, up to 2"
              : w.strength < 30
                ? "a little more time to your strength days"
                : null,
    },
    {
      key: "hard",
      name: "Hard effort",
      yours: `${Math.round(w.hard)} min a week`,
      goal: `${HARD_GOAL} min`,
      score: Math.min(1, w.hard / HARD_GOAL),
      add: w.hard < HARD_GOAL ? `${Math.ceil(HARD_GOAL - w.hard)} minutes a week that leave you out of breath` : null,
    },
    {
      key: "balance",
      name: "Balance and mobility",
      yours: `${times(w.balance)} a week`,
      goal: "2 days",
      score: two(w.balance),
      add: w.balance < 2 ? "balance or mobility work on 2 days, even 10 minutes" : null,
    },
  ];
  const met = parts.reduce((a, p) => a + p.score * WEIGHT[p.key], 0) / 100;
  return {
    level: Math.max(1, Math.min(99, Math.round(1 + 98 * met ** CURVE))),
    parts,
    fixes: parts.filter((p) => p.add && p.score < 0.98).sort((a, b) => (1 - b.score) * WEIGHT[b.key] - (1 - a.score) * WEIGHT[a.key]),
  };
}
