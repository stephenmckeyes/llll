// ---------------------------------------------------------------------------
// The mission planner (pure): what someone is getting ready for, turned into a
// week. An endurance goal gets one long day a week that grows toward it; anything
// else gets a couple of plain things to do. Suggestions only: they pick.
//
// How the long day grows: a run no more than 10% past the longest so far (a
// 5,205-runner study tied single runs beyond that to more injuries), walking and
// riding up to 15%, every fourth week easier, about 85% of the goal at the most,
// and a small last week. Sources in docs/BACKLOG-HISTORY.md, "The mission planner".
// ---------------------------------------------------------------------------

import { z } from "zod";

import type { DayOfWeek } from "@/lib/validators/rhythm";

import { formatClimb, M_PER_FT, M_PER_MI, M_PER_YD, type CardioType, type DistUnit } from "./cardio";
import { newEntryId, type WorkoutPlan } from "./entries";
import { haversineKm } from "./adventures";
import { INSTRUMENTS, isDated, LANGUAGES } from "./finish-line";
import type { LevelResult } from "./levels";
import { askedRace, isTri, raceM, TRI_KEYS, triLegs, type RaceKey, type TriKey } from "./races";

export const MISSION_KINDS = [
  "hike",
  "run",
  "bike",
  "swim",
  "ski",
  "triathlon",
  "climb",
  "paddle",
  "downhill",
  "surf",
  "dive",
  "skydive",
  "strength",
  "fitness",
  "learn",
  "other",
] as const;
export type MissionKind = (typeof MISSION_KINDS)[number];

/** The ones with a long day that grows. */
export const ENDURANCE = ["hike", "run", "bike", "swim", "ski"] as const satisfies readonly CardioType[];
export const isEndurance = (k: MissionKind): k is CardioType => (ENDURANCE as readonly string[]).includes(k);

export type Size = { distanceM: number; climbM: number };
/** `tri` = which triathlon: three sizes instead of one. */
export type Goal = { kind: MissionKind; size: Size | null; tri?: TriKey | null };

/** The parts of a triathlon, in the order they come. */
export const TRI_LEGS = ["swim", "bike", "run"] as const;
export type Leg = (typeof TRI_LEGS)[number];
export const legSize = (tri: TriKey, leg: Leg): Size => ({ distanceM: triLegs(tri)[leg], climbM: 0 });

const size = z.object({ distanceM: z.number().min(0).max(1_000_000), climbM: z.number().min(0).max(20_000) });
/** What's saved with a mission, enough to lay the long days out again. */
export const missionPlanSchema = z.object({
  kind: z.enum(MISSION_KINDS),
  size: size.nullable(),
  from: size.nullable(),
  /** The activity that holds the long days, and the one for the day itself. */
  longId: z.string().uuid().nullable(),
  dayId: z.string().uuid().nullable().default(null),
  unit: z.enum(["km", "mi"]),
  /** A triathlon: which one, and the activity for each part that grows. */
  tri: z.enum(TRI_KEYS).nullable().default(null),
  legs: z.array(z.object({ id: z.string().uuid(), kind: z.enum(TRI_LEGS), from: size.nullable() })).default([]),
  /** How they'll know they did it, when the name doesn't say (finish-line.ts). */
  finish: z.string().nullable().default(null),
});
export type MissionPlan = z.infer<typeof missionPlanSchema>;
export const parseMissionPlan = (raw: unknown): MissionPlan | null => {
  const r = missionPlanSchema.safeParse(raw);
  return r.success ? r.data : null;
};

// ---- What kind of thing is it ------------------------------------------------

export type Place = {
  category: string;
  distanceKm: number | null;
  elevationGainM: number | null;
  estDurationMinutes: number | null;
  /** The distances a race offers (races.ts). */
  races?: RaceKey[];
};

/** One of the distances people race. */
export const goalOfRace = (key: RaceKey): Goal =>
  isTri(key) ? { kind: "triathlon", size: null, tri: key } : { kind: "run", size: { distanceM: raceM(key), climbM: 0 } };

/** An adventure as a goal: one day of it, when it takes several. `race` = which of its distances. */
export function goalOfAdventure(a: Place, race: RaceKey | null = null): Goal {
  const races = a.races ?? [];
  const only = race && races.includes(race) ? race : races.length === 1 ? races[0] : null;
  if (a.category === "triathlon") return only ? goalOfRace(only) : { kind: "triathlon", size: null, tri: null };
  // Its own numbers know the hills; the shorter race on the same day has only its distance.
  if (only && !isTri(only) && (!a.distanceKm || Math.abs(a.distanceKm * 1000 - raceM(only)) > 1000)) return goalOfRace(only);
  const days = Math.max(1, Math.ceil((a.estDurationMinutes ?? 0) / 1440));
  const oneDay = a.distanceKm ? { distanceM: (a.distanceKm * 1000) / days, climbM: (a.elevationGainM ?? 0) / days } : null;
  const own = MISSION_KINDS.find((k) => k === a.category);
  // A camp, a viewpoint or wildlife with a walk to it is a hike to train for.
  const kind = own && own !== "other" ? own : oneDay ? "hike" : "other";
  return { kind, size: isEndurance(kind) ? oneDay : null };
}

const WORDS: Array<[MissionKind, RegExp]> = [
  ["skydive", /sky ?div|parachut/],
  ["dive", /\b(scuba|free ?div|div(e|ing))/],
  ["swim", /\bsw[iu]m/],
  ["downhill", /snowboard|downhill|\bski (resort|lesson)|learn to ski/],
  ["ski", /cross.?country|nordic|\bski/],
  ["surf", /\bsurf/],
  ["paddle", /kayak|canoe|\braft|paddle|\brow(ing)?\b/],
  ["climb", /\bclimb|boulder|\b5\.1?\d/],
  ["bike", /\bbik|cycl|\bride\b|gravel|century/],
  ["run", /\brun|marathon|\b(5|10)k\b|\bjog|\bultra|\brace\b|\bmiler\b/],
  ["hike", /\bhik|trek|summit|backpack|\bpeaks?\b|\bmount(ain)?s?\b|\bmt\.?\b|\bwalk|trail/],
  ["strength", /pull.?up|push.?up|sit.?up|\bplank|bench|squat|dead ?lift|muscle|stronger|strength|\blift/],
  ["learn", /learn|exam|study|\btest\b|\bread|writ|language|speak|fluent|book|course|degree|certif/],
  ["learn", new RegExp(`\\b(${LANGUAGES}|${INSTRUMENTS})\\b`)],
  ["fitness", /\bfit|shape|weight|health|energy|sleep/],
];

/** A guess from their own words, only used to suggest a week. `is` = what they say it is. */
export function goalOfText(text: string, is?: MissionKind): Goal {
  const t = text.toLowerCase();
  const asked = askedRace(text);
  const race = !is || asked?.sport === is ? asked : null;
  if (race?.sport === "triathlon") return { kind: "triathlon", size: null, tri: race.exact as TriKey | null };
  const kind = is ?? (race ? race.sport : WORDS.find(([, re]) => re.test(t))?.[0] ?? "other");
  if (!isEndurance(kind)) return { kind, size: null };
  const exact = race?.exact && !isTri(race.exact) ? raceM(race.exact) : 0;
  const said = t.match(/(\d+(?:[.,]\d+)?)\s*-?\s*(kilomet\w*|km|k|miles?|miler|mi|met(?:er|re)s?|m|yards?|yd)\b/);
  const per: Record<string, number> = { k: 1000, m: 1, y: M_PER_YD };
  let distanceM = 0;
  if (exact) distanceM = exact;
  else if (said) {
    const unit = said[2].startsWith("mi") ? M_PER_MI : per[said[2][0]];
    distanceM = Number(said[1].replace(",", ".")) * unit;
  } else if (/century/.test(t)) distanceM = 100 * M_PER_MI;
  else if (kind === "run" && /\bultra/.test(t)) distanceM = 50_000;
  const up = t.match(/(\d[\d,]*)\s*(feet|foot|ft)\b/);
  const climbM = up && kind !== "swim" ? Math.min(20_000, Number(up[1].replace(/,/g, "")) * M_PER_FT) : 0;
  const sane = distanceM >= 100 && distanceM <= 500_000;
  return { kind, size: sane ? { distanceM, climbM } : null };
}

/** The day it ends, on the calendar. A race is what you do that day. Next to "Practice Spanish",
 *  "Learn Spanish" would look like one more thing to do, so it says what it is. */
export function goalDay(m: { name: string; finish: string | null; adventure: boolean } & Goal): { name: string; /** Done on that day, not by then. */ onDay: boolean } {
  if (m.adventure || m.tri) return { name: m.name, onDay: true };
  if (m.size) {
    // "Get fit", with a 5K as the finish line: that day is the 5K.
    const fromFinish = m.finish && !goalOfText(m.name, m.kind).size && goalOfText(m.finish, m.kind).size;
    return { name: fromFinish ? m.finish!.charAt(0).toUpperCase() + m.finish!.slice(1) : m.name, onDay: true };
  }
  return isDated(m.name) ? { name: m.name, onDay: true } : { name: `Goal: ${m.name}`.slice(0, 120), onDay: false };
}

// ---- The long day ------------------------------------------------------------

/** Distance and climb as one number: 100 m up costs about as much as 1 km along. */
const cost = (kind: CardioType, s: Size) =>
  kind === "swim" ? s.distanceM : s.distanceM / 1000 + s.climbM / (kind === "bike" ? 50 : 100);

const GROWTH: Record<CardioType, number> = { run: 1.1, hike: 1.15, bike: 1.15, swim: 1.15, ski: 1.15 };
/** A first long day for someone starting from nothing. */
const FIRST: Record<CardioType, Size> = {
  hike: { distanceM: 2 * M_PER_MI, climbM: 0 },
  run: { distanceM: 1.5 * M_PER_MI, climbM: 0 },
  bike: { distanceM: 6 * M_PER_MI, climbM: 0 },
  swim: { distanceM: 200, climbM: 0 },
  ski: { distanceM: 2 * M_PER_MI, climbM: 0 },
};
const PEAK = 0.85;
const EASY = 0.7;
const LAST = 0.5;
export const MAX_WEEKS = 52;

/** What to pick from when nothing recent is on record: [miles, feet], or yards in the water. */
export const START_CHOICES: Record<CardioType, Size[]> = {
  hike: ([[2, 0], [4, 500], [8, 2000], [12, 3500]] as const).map(([mi, ft]) => ({ distanceM: mi * M_PER_MI, climbM: ft * M_PER_FT })),
  run: [1, 3, 6, 10, 15].map((mi) => ({ distanceM: mi * M_PER_MI, climbM: 0 })),
  bike: [5, 15, 30, 60].map((mi) => ({ distanceM: mi * M_PER_MI, climbM: 0 })),
  swim: [200, 500, 1000, 2000].map((m) => ({ distanceM: m, climbM: 0 })),
  ski: [2, 5, 10, 20].map((mi) => ({ distanceM: mi * M_PER_MI, climbM: 0 })),
};

export const addDays = (ymd: string, n: number) =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The next time that weekday comes around, that day included. */
export function nextWeekday(from: string, day: DayOfWeek): string {
  const names: DayOfWeek[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const now = new Date(`${from}T00:00:00Z`).getUTCDay();
  return addDays(from, (names.indexOf(day) - now + 7) % 7);
}

/** The first of the picked weekdays to come around. */
export const firstOf = (from: string, days: DayOfWeek[]): string => days.map((d) => nextWeekday(from, d)).sort()[0];

/** How many long days it takes, the small last one included. */
export function weeksNeeded(kind: CardioType, goal: Size, from: Size | null): number {
  const start = cost(kind, from ?? FIRST[kind]);
  const want = cost(kind, goal) * PEAK;
  const steps = want <= start ? 1 : Math.ceil(Math.log(want / start) / Math.log(GROWTH[kind]) - 1e-9);
  return Math.min(MAX_WEEKS, steps + 1 + Math.floor(steps / 3) + 1);
}

/** The first day they'd be ready, a week after the last long one. */
export const readyOn = (kind: CardioType, goal: Size, from: Size | null, firstLong: string): string =>
  addDays(firstLong, weeksNeeded(kind, goal, from) * 7);

export type LongDay = Size & { date: string; /** Of the goal, 0 to 1. */ share: number; easy: boolean };

/**
 * One long day a week from `firstLong` until the goal. With time to spare it rises
 * evenly; with too little it still never jumps, and stops short of the goal.
 */
export function longDays(kind: CardioType, goal: Size, from: Size | null, firstLong: string, target: string): LongDay[] {
  const weeks = Math.min(MAX_WEEKS, Math.ceil(daysBetween(firstLong, target) / 7));
  if (weeks < 1) return [];
  const full = cost(kind, goal);
  const start = Math.min(cost(kind, from ?? FIRST[kind]), full * PEAK);
  // The last one is small, and every fourth is easier; the rest climb.
  const isLast = (i: number) => i === weeks - 1 && weeks > 1;
  const isEasy = (i: number) => !isLast(i) && i % 4 === 3 && i !== weeks - 2;
  const climbing = Array.from({ length: weeks }, (_, i) => i).filter((i) => !isLast(i) && !isEasy(i)).length;
  const each = climbing > 1 ? Math.min(GROWTH[kind], (full * PEAK / start) ** (1 / (climbing - 1))) : 1;
  let peak = start;
  let n = 0;
  return Array.from({ length: weeks }, (_, i) => {
    const easy = isLast(i) || isEasy(i);
    if (!easy && n++ > 0) peak = Math.min(full * PEAK, peak * each);
    const share = (peak * (isLast(i) ? LAST : easy ? EASY : 1)) / full;
    return { date: addDays(firstLong, i * 7), share, easy, distanceM: goal.distanceM * share, climbM: goal.climbM * share };
  });
}

/** The same size on every day they picked that week. One a week is what's advised (`cautions`). */
export const onDays = (weeks: LongDay[], days: DayOfWeek[], target: string): LongDay[] =>
  days.length < 2
    ? weeks
    : weeks.flatMap((w) => days.map((d) => nextWeekday(w.date, d)).sort().flatMap((date) => (date < target ? [{ ...w, date }] : [])));

/** One point a week for the chart, when some weeks have more than one: done once any of them is. */
export function byWeek<T extends { date: string; share: number; done: boolean; missed: boolean }>(days: T[]): T[] {
  const weeks: T[] = [];
  for (const d of days) {
    const w = weeks[weeks.length - 1];
    if (!w || daysBetween(w.date, d.date) >= 7) weeks.push({ ...d });
    else Object.assign(w, { share: Math.max(w.share, d.share), done: w.done || d.done, missed: w.missed && d.missed });
  }
  return weeks;
}

/** Does the plan get close enough to the goal? */
export const falls = (days: LongDay[]): boolean => days.length === 0 || Math.max(...days.map((d) => d.share)) < PEAK - 0.05;

/** What distances are said in: miles or km, and yards or meters in the water. */
export const metersPer = (kind: MissionKind, u: DistUnit): number => (kind === "swim" ? (u === "mi" ? M_PER_YD : 1) : u === "mi" ? M_PER_MI : 1000);

/** Round distances to draw lines at, up to a goal of this many miles (or km, yards, meters).
 *  A few, and none so close to the goal that the two labels touch. */
export function distanceMarks(goal: number): number[] {
  const step = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => goal / s <= 4.5) ?? 10_000;
  const marks: number[] = [];
  for (let m = step; m <= goal * 0.82; m += step) marks.push(m);
  return marks;
}

/** Why the long days rise and dip, for under their chart. */
export function climbNote(kind: CardioType, weeks: LongDay[], goal: Size, u: DistUnit): string {
  const far = (share: number) => sayDistance(kind, goal.distanceM * share, u);
  const top = Math.max(...weeks.map((w) => w.share));
  const dips = weeks.slice(0, -1).filter((w) => w.easy).length;
  const rise =
    top - weeks[0].share < 0.03
      ? "You can already go about this far, so this keeps you ready."
      : `From ${far(weeks[0].share)} to ${far(top)}, a little farther most weeks${falls(weeks) ? "" : `, so ${far(1)} is within reach`}.`;
  return `${rise} ${dips > 1 ? "The dips are easier weeks, so you recover." : dips ? "The dip is an easier week, so you recover." : "The last one is short, so you start fresh."}`;
}

const near = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);
/** "4.5 mi", "900 yd": what you'd say out loud. */
export function sayDistance(kind: CardioType, m: number, u: DistUnit): string {
  if (kind === "swim") return u === "mi" ? `${near(m / M_PER_YD, 50).toLocaleString("en-US")} yd` : `${near(m, 50).toLocaleString("en-US")} m`;
  const n = u === "mi" ? m / M_PER_MI : m / 1000;
  return `${near(n, n < 10 ? 0.5 : 1)} ${u}`;
}
export function saySize(kind: CardioType, s: Size, u: DistUnit): string {
  const far = sayDistance(kind, s.distanceM, u);
  const step = u === "mi" ? 100 * M_PER_FT : 25;
  return s.climbM >= step ? `${far} with ${formatClimb(near(s.climbM, step), u)} of climb` : far;
}

const DO: Record<CardioType, string> = { hike: "Hike", run: "Run", bike: "Ride", swim: "Swim", ski: "Ski" };

const outing = (kind: CardioType, s: { distanceM: number; climbM: number | null }) => ({
  id: newEntryId("x"),
  name: DO[kind],
  sets: 1,
  target: null,
  measure: "reps" as const,
  weight: null,
  restSec: 0,
  type: kind,
  distanceM: s.distanceM,
  climbM: s.climbM || null,
  packKg: null,
});
const workoutOf = (exercises: WorkoutPlan["exercises"], u: DistUnit): WorkoutPlan => ({ unit: u === "mi" ? "lb" : "kg", distUnit: u, exercises });
/** One outing as a workout, so completing it only asks for the time. */
export const outingWorkout = (kind: CardioType, s: { distanceM: number; climbM: number | null }, u: DistUnit): WorkoutPlan => workoutOf([outing(kind, s)], u);
/** The three parts of race day. */
export const triWorkout = (tri: TriKey, u: DistUnit): WorkoutPlan => workoutOf(TRI_LEGS.map((leg) => outing(leg, legSize(tri, leg))), u);

/** What the day's row says, and the workout that Complete opens with the distance filled in. */
export function longDayRow(kind: CardioType, d: LongDay, u: DistUnit, tip = ""): { scheduled_for: string; notes: string; workout: WorkoutPlan } {
  const m = metersPer(kind, u);
  const said = Number(sayDistance(kind, d.distanceM, u).replace(/,/g, "").split(" ")[0]);
  const step = u === "mi" ? 100 * M_PER_FT : 25;
  const words = [`About ${saySize(kind, d, u)}.`, d.easy ? "Smaller on purpose, so you recover." : "", tip];
  return {
    scheduled_for: d.date,
    notes: words.filter(Boolean).join(" "),
    workout: outingWorkout(kind, { distanceM: Math.round(said * m), climbM: d.climbM >= step ? near(d.climbM, step) : null }, u),
  };
}

/** Their biggest recent one of that kind, if there is one on record. */
export function knownStart(results: LevelResult[], kind: CardioType, today: string): Size | null {
  const recent = results
    .filter((r) => r.kind === kind && r.distanceM > 0 && daysBetween(r.date, today) <= 90 && daysBetween(r.date, today) >= 0)
    .map((r) => ({ distanceM: r.distanceM, climbM: r.climbM ?? 0 }));
  return recent.length ? recent.reduce((a, b) => (cost(kind, b) > cost(kind, a) ? b : a)) : null;
}

// ---- Something close by --------------------------------------------------------

/** A few to start from: a small, a middling and a big hike near them, and the closest of three other kinds. */
export function pickNearby<T extends Place & { id: string; lat: number; lng: number; done?: boolean }>(list: T[], from: { lat: number; lng: number }): T[] {
  const away = new Map(list.map((a) => [a.id, haversineKm(from, a)]));
  const near = (km: number) => list.filter((a) => !a.done && away.get(a.id)! <= km);
  const pool = near(80).length >= 6 ? near(80) : near(300);
  const hikes = pool
    .flatMap((a) => (a.category === "hike" && a.distanceKm ? [{ a, size: cost("hike", { distanceM: a.distanceKm * 1000, climbM: a.elevationGainM ?? 0 }) }] : []))
    .sort((x, y) => x.size - y.size)
    .map((x) => x.a);
  const three = [0.3, 0.6, 0.9].flatMap((q) => hikes[Math.floor(q * (hikes.length - 1))] ?? []);
  const others: T[] = [];
  for (const a of pool.filter((x) => x.category !== "hike").sort((x, y) => away.get(x.id)! - away.get(y.id)!))
    if (others.length < 3 && !others.some((o) => o.category === a.category)) others.push(a);
  return [...new Set([...three, ...others])];
}

// ---- The week ----------------------------------------------------------------

export type PlanItem = {
  key: string;
  name: string;
  /** How long it takes, theirs to change; 0 = not said. Missing = not a thing of minutes. */
  minutes?: number;
  /** Empty = once, tomorrow. */
  days: DayOfWeek[];
  notes?: string;
  /** The long day that grows. */
  long?: boolean;
  /** Which part of a triathlon it is. */
  leg?: Leg;
  /** Works muscles that need a day off after. */
  strength?: boolean;
  /** Offered, but not picked: a week that's easy to keep beats a full one. */
  extra?: boolean;
};

export function sayMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} hour${h > 1 ? "s" : ""}`, m && `${m} minute${m > 1 ? "s" : ""}`].filter(Boolean).join(" ");
}
/** "Practice, 20 minutes", the way it's written on the calendar. */
export function withMinutes(name: string, minutes: number | undefined): string {
  // They wrote it in the name themselves.
  if (!minutes || /\d\s*(min|hour|hr)/i.test(name)) return name;
  const said = sayMinutes(minutes);
  return `${name.slice(0, 118 - said.length)}, ${said}`;
}

const LEGS = "Squats, step-ups, calf raises and planks. Lower yourself slowly: going down is what tires legs most.";
const PULL = "Pull-ups or rows, dead hangs and planks.";
const legs = (days: DayOfWeek[], extra = true): PlanItem => ({ key: "legs", name: "Leg and core strength", minutes: 20, days, notes: LEGS, extra, strength: true });
const pull = (days: DayOfWeek[], extra = false): PlanItem => ({ key: "pull", name: "Pull and core strength", minutes: 20, days, notes: PULL, extra, strength: true });

const WEEKS: Record<MissionKind, PlanItem[]> = {
  hike: [
    { key: "long", name: "Long hike", days: ["sat"], long: true },
    { key: "mid", name: "Walk uphill or take stairs", minutes: 30, days: ["tue", "thu"] },
    legs(["mon"]),
  ],
  run: [
    { key: "long", name: "Long run", days: ["sat"], long: true, notes: "Slow enough to talk." },
    { key: "mid", name: "Easy run", minutes: 30, days: ["tue", "thu"], notes: "Slow enough to talk. Walk breaks count." },
    legs(["mon"]),
  ],
  bike: [
    { key: "long", name: "Long ride", days: ["sat"], long: true },
    { key: "mid", name: "Ride", minutes: 45, days: ["tue", "thu"] },
    legs(["mon"]),
  ],
  swim: [
    { key: "long", name: "Long swim", days: ["sat"], long: true, notes: "Rest at the wall as often as you like. Never swim alone in open water." },
    { key: "mid", name: "Swim short repeats", minutes: 30, days: ["tue", "thu"] },
    pull(["mon"], true),
  ],
  ski: [
    { key: "long", name: "Long ski", days: ["sat"], long: true, notes: "No snow yet? Roller ski, hike or run instead." },
    { key: "mid", name: "Ski, run or brisk walk", minutes: 40, days: ["tue", "thu"] },
    legs(["mon"]),
  ],
  triathlon: [
    { key: "swim", name: "Long swim", days: ["tue"], long: true, leg: "swim", notes: "Rest at the wall as often as you like. Never swim alone in open water." },
    { key: "run", name: "Long run", days: ["thu"], long: true, leg: "run", notes: "Slow enough to talk." },
    { key: "bike", name: "Long ride", days: ["sat"], long: true, leg: "bike", notes: "Some weeks, run for 10 minutes right after." },
    { key: "mid", name: "Swim short repeats", minutes: 30, days: ["fri"], extra: true },
    legs(["mon"]),
  ],
  climb: [
    { key: "main", name: "Climb", days: ["tue", "sat"], notes: "Mostly just below your limit. Rest a day in between.", strength: true },
    pull(["thu"]),
  ],
  paddle: [
    { key: "main", name: "Paddle", days: ["sat"], notes: "Practice getting back in from the water with someone beside you." },
    pull(["tue", "thu"]),
  ],
  downhill: [
    legs(["tue", "thu"], false),
    { key: "main", name: "Ski or snowboard day", days: ["sat"] },
  ],
  surf: [
    { key: "main", name: "Surf, or a lesson", days: ["sat"] },
    { key: "swim", name: "Swim", minutes: 30, days: ["tue"] },
    { key: "pop", name: "Pop-ups and balance", minutes: 10, days: ["mon", "wed", "fri"], extra: true },
  ],
  dive: [
    { key: "swim", name: "Swim", minutes: 30, days: ["tue", "sat"] },
    { key: "ask", name: "Call a dive shop about lessons", days: [] },
  ],
  skydive: [
    { key: "ask", name: "Call the drop zone and book it", days: [], notes: "Ask about age, weight and health limits, and what weather cancels." },
    legs(["mon", "thu"]),
  ],
  strength: [
    { key: "main", name: "Strength", minutes: 40, days: ["mon", "wed", "fri"], notes: "The lift you're after goes first, while you're fresh.", strength: true },
    { key: "walk", name: "Walk", minutes: 30, days: ["tue", "sat"], extra: true },
  ],
  fitness: [
    { key: "walk", name: "Walk", minutes: 30, days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] },
    legs(["mon", "thu"], false),
  ],
  learn: [
    { key: "main", name: "Practice", minutes: 20, days: ["mon", "tue", "wed", "thu", "fri"] },
    { key: "longer", name: "Longer session", minutes: 60, days: ["sat"], extra: true },
  ],
  other: [
    { key: "main", name: "Work on it", minutes: 30, days: ["tue", "thu"] },
    { key: "longer", name: "Longer session", minutes: 60, days: ["sat"], extra: true },
  ],
};

/** What to do each week. `certificates` = ones it takes and they don't have yet; `event` = an
 *  official race, which starts with signing up. */
export function weekFor(goal: Goal, certificates: string[] = [], event: { name: string; url: string } | null = null): PlanItem[] {
  return [
    ...(event ? [{ key: "signup", name: `Sign up for ${event.name}`.slice(0, 120), days: [], notes: event.url }] : []),
    // Without a size there's nothing to grow toward.
    ...WEEKS[goal.kind].map((i) => (goal.size || goal.tri ? i : { ...i, long: false })),
    ...certificates.map((c, i) => ({ key: `cert${i}`, name: `Sign up for: ${c}`, days: [] })),
  ];
}

// ---- When a week is too much -----------------------------------------------------

const WEEK: DayOfWeek[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export type Caution = { title: string; why: string; /** The days to mark. */ days: DayOfWeek[] };
/** Under this key: about the week, not one thing in it. */
export const WHOLE_WEEK = "week";
const ONE_LONG: Record<CardioType, string> = { hike: "long hike", run: "long run", bike: "long ride", swim: "long swim", ski: "long ski" };
/** Easy walking or practice every day is fine; these need a day off. */
const NEEDS_REST: MissionKind[] = ["run", "swim", "bike", "ski", "triathlon", "climb", "strength"];

/** What isn't recommended about a week, by item. They can still have it: this only says so. */
export function cautions(
  kind: MissionKind,
  /** `keep` = the long day we suggested: the others are the extra ones. */
  items: Array<Pick<PlanItem, "key" | "days" | "long" | "leg" | "strength"> & { keep?: DayOfWeek }>
): Record<string, Caution> {
  const out: Record<string, Caution> = {};
  for (const i of items) {
    const days = WEEK.filter((d) => i.days.includes(d));
    const sport = i.leg ?? (isEndurance(kind) ? kind : null);
    if (i.long && sport && days.length > 1)
      out[i.key] = {
        title: `More than one ${ONE_LONG[sport]} a week`,
        why: "Most plans have one. It takes a few easy days to recover from, so a second one makes getting hurt more likely.",
        days: days.filter((d) => d !== (i.keep && days.includes(i.keep) ? i.keep : days[0])),
      };
    // The day right after, Monday after Sunday too.
    const after = i.strength ? days.filter((d) => days.length > 1 && days.includes(WEEK[(WEEK.indexOf(d) + 6) % 7])) : [];
    if (after.length > 0)
      out[i.key] = { title: "Strength two days in a row", why: "Muscles get stronger on the days in between. Give them a day off after each time.", days: after };
  }
  if (NEEDS_REST.includes(kind) && WEEK.every((d) => items.some((i) => i.days.includes(d))))
    out[WHOLE_WEEK] = { title: "No day off", why: "There's something every day of the week. Most people need at least one day off to get stronger from the rest.", days: [] };
  return out;
}

// ---- Where it stands ---------------------------------------------------------

/** "in 6 weeks", "in 3 days", "today". Null once it's past. */
export function countdown(target: string | null, today: string): string | null {
  if (!target) return null;
  const n = daysBetween(today, target);
  if (n < 0) return null;
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  return n < 21 ? `in ${n} days` : n < 120 ? `in ${Math.round(n / 7)} weeks` : `in ${Math.round(n / 30.44)} months`;
}

export type NextStep =
  | { kind: "did-it" }
  | { kind: "plan-week" }
  | { kind: "back" }
  | { kind: "friend" }
  | { kind: "road"; adventureId: string }
  | { kind: "invite" }
  | { kind: "keep-going" };

/** One thing at a time: the first that hasn't happened yet. */
export function nextStep(m: {
  targetDate: string | null;
  today: string;
  weekly: number;
  everDone: number;
  withFriends: number;
  /** The next easier adventure on the way that isn't done. */
  road: string | null;
  adventure: boolean;
  invited: boolean;
  /** Its workout plan went on without them for two weeks. */
  away?: boolean;
}): NextStep {
  const left = m.targetDate ? daysBetween(m.today, m.targetDate) : null;
  if (left !== null && left < 0) return { kind: "did-it" };
  if (m.weekly === 0) return { kind: "plan-week" };
  if (m.away) return { kind: "back" };
  // Today's list is on top of the page: that's the next step until something's done.
  if (m.everDone === 0) return { kind: "keep-going" };
  if (m.withFriends === 0) return { kind: "friend" };
  if (m.adventure && !m.invited && left !== null && left <= 21) return { kind: "invite" };
  // An outing on the way once a couple of weeks are in.
  if (m.road && m.everDone >= 3) return { kind: "road", adventureId: m.road };
  return { kind: "keep-going" };
}
