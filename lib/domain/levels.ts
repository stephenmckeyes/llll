// ---------------------------------------------------------------------------
// Levels 1–99 for running and hiking. The rules and where the numbers come
// from: docs/LEVELS.md. One scale for everyone, proven by real results.
//
// Pure: every level is worked out from logged results on read, so editing or
// deleting a result can never leave a stale level behind.
// ---------------------------------------------------------------------------

import { KG_PER_LB, formatClock, formatClimb, type DistUnit, type CardioType } from "./cardio";

export type SkillKey = "hiking" | "sprint" | "middle" | "distance" | "ultra";

/** What a skill's sport looks like everywhere; a new sport adds one entry. */
export const SPORTS = {
  hike: { emoji: "🥾", bar: "bg-emerald-600 dark:bg-emerald-500", edge: "border-l-emerald-600 dark:border-l-emerald-500" },
  run: { emoji: "🏃", bar: "bg-sky-600 dark:bg-sky-500", edge: "border-l-sky-600 dark:border-l-sky-500" },
} as const;

export type Skill = {
  key: SkillKey;
  sport: keyof typeof SPORTS;
  name: string;
  covers: string;
  /** The first result to log. */
  find: string;
  /** How to reach the next level. */
  train: string;
};

export const SKILLS: Skill[] = [
  {
    key: "hiking",
    sport: "hike",
    name: "Hiking",
    covers: "Your biggest day on foot, with or without a pack",
    find: "Log your biggest hike or walk.",
    train: "Add a little distance or climb at a time, and time your hikes.",
  },
  {
    key: "sprint",
    sport: "run",
    name: "Sprint running",
    covers: "Up to 200 m",
    find: "Time an all-out 100 or 200 m.",
    train: "Short, all-out sprints with full rests, once or twice a week.",
  },
  {
    key: "middle",
    sport: "run",
    name: "Middle-distance running",
    covers: "400 m to 1 mile",
    find: "Time an all-out 400 m, 800 m or mile.",
    train: "Hard repeats of 200 to 400 m with full rests once a week, on top of easy running.",
  },
  {
    key: "distance",
    sport: "run",
    name: "Distance running",
    covers: "Past a mile, up to a marathon",
    find: "Time a hard run, such as a 5K.",
    train: "Mostly easy runs you can talk through, plus one harder session a week.",
  },
  {
    key: "ultra",
    sport: "run",
    name: "Ultra running",
    covers: "Beyond a marathon",
    find: "Time a run longer than a marathon.",
    train: "Build your longest run up slowly, on top of plenty of easy miles.",
  },
];
export const skillFor = (key: SkillKey): Skill => SKILLS.find((s) => s.key === key)!;

export type LevelResult = {
  id: string;
  kind: CardioType;
  /** YYYY-MM-DD */
  date: string;
  distanceM: number;
  timeSec: number | null;
  climbM: number | null;
  packKg: number | null;
  source: "manual" | "workout" | "adventure";
  /** Answered from memory with a rough choice, not a logged outing. */
  estimated: boolean;
  label: string | null;
  adventureId: string | null;
};

type Pt = [number, number];

/** Interpolate y over ln(x); the end segments continue past the table. */
function logInterp(pts: Pt[], x: number, clamp: boolean): number {
  if (clamp && x <= pts[0][0]) return pts[0][1];
  if (clamp && x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  let i = 1;
  while (i < pts.length - 1 && x > pts[i][0]) i++;
  const [ax, ay] = pts[i - 1];
  const [bx, by] = pts[i];
  return ay + ((by - ay) * Math.log(x / ax)) / Math.log(bx / ax);
}

// ---- Running -----------------------------------------------------------------

// World record seconds, frozen as of Dec 2026 so levels never move.
const RECORDS: Pt[] = [
  [60, 6.34],
  [100, 9.58],
  [200, 19.19],
  [400, 43.03],
  [800, 100.91],
  [1609.344, 222.66],
  [5000, 755.36],
  [10000, 1571],
  [21097.5, 3411],
  [42195, 7170],
  [50000, 9523],
  [100000, 21935],
];
const LOG_RECORDS: Pt[] = RECORDS.map(([d, t]) => [d, Math.log(t)]);
// Share of record speed at level 1 and level 99; level 50 is halfway to 100%.
const FLOOR: Pt[] = [[200, 0.44], [400, 0.36], [800, 0.28], [1609.344, 0.2]];
const TOP: Pt[] = [[800, 0.93], [1609.344, 0.9], [5000, 0.88]];

const recordTime = (m: number) => Math.exp(logInterp(LOG_RECORDS, m, false));

export const MIN_RUN_M = 60;

/** Which running skill a distance counts for (small margins for GPS). */
export function runSkill(distanceM: number): Exclude<SkillKey, "hiking"> | null {
  if (distanceM < MIN_RUN_M) return null;
  if (distanceM <= 210) return "sprint";
  if (distanceM <= 1700) return "middle";
  if (distanceM <= 43000) return "distance";
  return "ultra";
}

export function fasterThanRecord(distanceM: number, timeSec: number): boolean {
  return distanceM >= MIN_RUN_M && timeSec < recordTime(distanceM);
}

const clampLevel = (l: number) => Math.min(99, Math.max(1, l));

/** Exact (fractional) level of a run, or null if it can't be scored. */
export function runLevel(distanceM: number, timeSec: number | null): number | null {
  if (!timeSec || !runSkill(distanceM) || fasterThanRecord(distanceM, timeSec)) return null;
  const share = recordTime(distanceM) / timeSec;
  const lo = logInterp(FLOOR, distanceM, true);
  const hi = logInterp(TOP, distanceM, true);
  const mid = (1 + lo) / 2;
  return clampLevel(
    share <= mid ? 1 + (49 * (share - lo)) / (mid - lo) : 50 + (49 * (share - mid)) / (hi - mid)
  );
}

/** The time that reaches a level at a distance. */
export function timeForLevel(distanceM: number, level: number): number {
  const lo = logInterp(FLOOR, distanceM, true);
  const hi = logInterp(TOP, distanceM, true);
  const mid = (1 + lo) / 2;
  const share =
    level <= 50 ? lo + ((mid - lo) * (level - 1)) / 49 : mid + ((hi - mid) * (level - 50)) / 49;
  return recordTime(distanceM) / share;
}

// ---- Hiking --------------------------------------------------------------------

const HIKE: Pt[] = [[2, 1], [6, 10], [13, 25], [34, 50], [65, 75], [120, 99]];
const MAX_PACK_LB = 60;

export type Outing = Pick<LevelResult, "distanceM" | "climbM" | "packKg" | "timeSec">;

/** Distance + climb + pack as one number, in km of flat walking. */
export function effortKm(o: Omit<Outing, "timeSec">): number {
  const packLb = Math.min((o.packKg ?? 0) / KG_PER_LB, MAX_PACK_LB);
  return (o.distanceM / 1000 + (o.climbM ?? 0) / 100) * (1 + 0.005 * packLb);
}

/** The steady pace (effort km/h, stops included) a day of this size expects:
 *  4 up to a level-25 day, rising to 5 from a level-50 day. */
function expectedPace(effort: number): number {
  return logInterp([[13, 4], [34, 5]], effort, true);
}

/** Slower than the expected pace counts as a proportionally shorter day, so
 *  pace can hold a level back but never push it up. */
export function countedEffort(o: Outing): number {
  const e = effortKm(o);
  if (!o.timeSec) return e;
  return e * Math.min(1, e / (o.timeSec / 3600) / expectedPace(e));
}

export const effortLevel = (effort: number) => clampLevel(logInterp(HIKE, effort, false));

/** When pace held an outing back: the level its size alone is worth, and the
 *  time that would have earned it. Null when pace cost nothing. */
export function heldBackByPace(o: Outing): { level: number; underSec: number } | null {
  const own = hikeLevel(o);
  const e = effortKm(o);
  const level = Math.floor(effortLevel(e) + 1e-6);
  if (own === null || Math.floor(own + 1e-6) >= level) return null;
  return { level, underSec: Math.floor((e / expectedPace(e)) * 3600) };
}

export function hikeLevel(o: Outing): number | null {
  if (!(o.distanceM > 0)) return null;
  if (o.timeSec && fasterThanRecord(o.distanceM, o.timeSec)) return null;
  return effortLevel(countedEffort(o));
}

function effortForLevel(level: number): number {
  const inv: Pt[] = HIKE.map(([e, l]) => [l, Math.log(e)]);
  let i = 1;
  while (i < inv.length - 1 && level > inv[i][0]) i++;
  const [al, ae] = inv[i - 1];
  const [bl, be] = inv[i];
  return Math.exp(ae + ((be - ae) * (level - al)) / (bl - al));
}

// ---- A skill's level from everything logged --------------------------------------

/** Results older than this no longer set the current level. */
export const CURRENT_DAYS = 365;

export function resultLevel(r: LevelResult, key: SkillKey): number | null {
  // Every run also counts as a hike; a hike never counts as a run.
  if (key === "hiking") return hikeLevel(r.kind === "run" ? { ...r, packKg: null } : r);
  if (r.kind !== "run" || runSkill(r.distanceM) !== key) return null;
  return runLevel(r.distanceM, r.timeSec);
}

export type Scored = { result: LevelResult; level: number };
export type SkillStanding = {
  /** Whole level, rounded down: it has to be reached. */
  level: number;
  /** With the fraction, for progress to the next level. */
  exact: number;
  state: "proven" | "estimated" | "old";
  from: LevelResult;
  /** A higher best from more than a year ago. */
  pastBest: Scored | null;
  scored: Scored[];
};

function dayNumber(d: string): number {
  return Math.floor(Date.parse(`${d}T00:00:00Z`) / 86400000);
}

export function standing(
  results: LevelResult[],
  key: SkillKey,
  today: string
): SkillStanding | null {
  const scored = results
    .map((result) => ({ result, level: resultLevel(result, key) }))
    .filter((s): s is Scored => s.level !== null)
    // Best first; on a tie, a real outing before an estimate, then the newest.
    .sort(
      (a, b) =>
        b.level - a.level ||
        Number(a.result.estimated) - Number(b.result.estimated) ||
        b.result.date.localeCompare(a.result.date)
    );
  if (scored.length === 0) return null;
  const now = dayNumber(today);
  const current = scored.find((s) => now - dayNumber(s.result.date) <= CURRENT_DAYS);
  const top = current ?? scored[0];
  return {
    // The tiny nudge keeps "exactly level 50" from flooring to 49.
    level: Math.floor(top.level + 1e-6),
    exact: top.level,
    state: !current ? "old" : top.result.estimated ? "estimated" : "proven",
    from: top.result,
    pastBest:
      current && Math.floor(scored[0].level) > Math.floor(top.level) ? scored[0] : null,
    scored,
  };
}

const SHOWN_AT: Record<Exclude<SkillKey, "hiking">, [number, string]> = {
  sprint: [200, "200 m"],
  middle: [1609.344, "Mile"],
  distance: [5000, "5K"],
  ultra: [50000, "50K"],
};

/** What a level means in plain terms, rounded so it really reaches the level: "5K in 20:58", "14.8 mi with 3,300 ft of climbing". */
export function levelMeaning(key: SkillKey, level: number, u: DistUnit): string {
  if (key !== "hiking") {
    const [m, name] = SHOWN_AT[key];
    return `${name} in ${formatClock(Math.floor(timeForLevel(m, level)))}`;
  }
  const e = effortForLevel(level);
  const m = e * 0.7 * 1000;
  const climb = e * 0.3 * 100;
  const step = u === "mi" ? 100 * 0.3048 : 10;
  const dist = u === "mi" ? m / 1609.344 : m / 1000;
  // Round up, so doing what it says really reaches the level.
  return `${Math.ceil(dist * 10) / 10} ${u} with ${formatClimb(Math.ceil(climb / step) * step, u)} of climbing`;
}

export const SKILL_NAME = Object.fromEntries(SKILLS.map((s) => [s.key, s.name])) as Record<SkillKey, string>;
export const isSkillKey = (v: unknown): v is SkillKey => SKILLS.some((s) => s.key === v);

/** "About 9.2 mi with 2,100 ft of climbing in a day." / "About a 5K in 25:00." */
export function levelInPlainWords(key: SkillKey, level: number, u: DistUnit): string {
  const m = levelMeaning(key, level, u);
  return key === "hiking" ? `About ${m} in a day.` : `About a ${m.charAt(0).toLowerCase()}${m.slice(1)}.`;
}

/** The viewer's whole level per skill; null where nothing counts yet. */
export type MyLevels = Record<SkillKey, number | null>;
export function levelsFrom(results: LevelResult[], today: string): MyLevels {
  return Object.fromEntries(
    SKILLS.map((s) => [s.key, standing(results, s.key, today)?.level ?? null])
  ) as MyLevels;
}

// ---- Predicting an adventure -------------------------------------------------------

/** Kinds of outing that have a level so far. */
export const onFootKind = (c: string): c is CardioType => c === "hike" || c === "run";

export type OnFoot = { level: number | null; effortPerHour: number | null };
/** What the viewer can do on foot; runs are kept apart for run adventures. */
export type Fitness = { hike: OnFoot; run: OnFoot };

function onFoot(results: LevelResult[], today: string): OnFoot {
  const paces = results
    .filter((r) => r.timeSec && hikeLevel(r) !== null)
    .filter((r) => dayNumber(today) - dayNumber(r.date) <= CURRENT_DAYS)
    .filter((r) => effortKm(r) >= 3)
    .map((r) => effortKm(r) / ((r.timeSec as number) / 3600))
    .sort((a, b) => a - b);
  const mid = paces.length >> 1;
  return {
    level: standing(results, "hiking", today)?.level ?? null,
    effortPerHour:
      paces.length === 0 ? null : paces.length % 2 ? paces[mid] : (paces[mid - 1] + paces[mid]) / 2,
  };
}

export function fitnessFrom(results: LevelResult[], today: string): Fitness {
  const runs = results.filter((r) => r.kind === "run");
  const hikes = results.filter((r) => r.kind === "hike");
  const all = onFoot(results, today);
  return {
    // Running pace says nothing about hiking time, so use hikes only for it.
    hike: { level: all.level, effortPerHour: onFoot(hikes, today).effortPerHour },
    run: onFoot(runs, today),
  };
}

/** The biggest day on foot in the last year, as effort km. */
export function biggestDay(results: LevelResult[], today: string): number | null {
  const recent = results.filter((r) => dayNumber(today) - dayNumber(r.date) <= CURRENT_DAYS).map(countedEffort);
  return recent.length ? Math.max(...recent) : null;
}

export type Verdict = "ready" | "stretch" | "not_yet";
export const VERDICT_LABEL: Record<Verdict, string> = {
  ready: "Ready",
  stretch: "Stretch",
  not_yet: "Not yet",
};

export type Outlook = {
  kind: CardioType;
  needs: number;
  mine: number | null;
  verdict: Verdict | null;
  /** At the viewer's usual pace; null when unknown or more than one day. */
  expectedSec: number | null;
};

/** How an adventure compares with what the viewer has done. Null when it isn't
 *  on foot or its distance isn't known. Fitness only: never terrain. */
export function outlook(
  a: {
    category: string;
    distanceKm: number | null;
    elevationGainM: number | null;
    estDurationMinutes: number | null;
  },
  fitness: Fitness
): Outlook | null {
  if (!onFootKind(a.category) || !a.distanceKm) return null;
  const me = fitness[a.category];
  const total = effortKm({ distanceM: a.distanceKm * 1000, climbM: a.elevationGainM, packKg: null });
  const days = Math.max(1, Math.ceil((a.estDurationMinutes ?? 0) / 1440));
  const needs = Math.round(effortLevel(total / days));
  const gap = me.level === null ? null : needs - me.level;
  return {
    kind: a.category,
    needs,
    mine: me.level,
    verdict: gap === null ? null : gap <= 3 ? "ready" : gap <= 12 ? "stretch" : "not_yet",
    expectedSec: days === 1 && me.effortPerHour ? (total / me.effortPerHour) * 3600 : null,
  };
}
