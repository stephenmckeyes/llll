// ---------------------------------------------------------------------------
// Levels 1–99 for every skill. The rules and where the numbers come from:
// docs/LEVELS.md. One scale for everyone, proven by real results. Running and
// hiking are worked out here, the other sports in sports.ts.
//
// Pure: every level is worked out from logged results on read, so editing or
// deleting a result can never leave a stale level behind.
// ---------------------------------------------------------------------------

import { KG_PER_LB, formatClock, formatClimb, type DistUnit, type CardioType } from "./cardio";
import { clampLevel, logInterp, logInverse, type Pt } from "./interp";
import {
  GRADES,
  gradeForLevel,
  gradeLevel,
  rideEffortLevel,
  rideForLevel,
  rideKm,
  rideLevel,
  ridePace,
  skiLevel,
  skiTimeForLevel,
  swimLevel,
  swimTimeForLevel,
  tooFastRide,
  tooFastSki,
  tooFastSwim,
} from "./sports";
import { rangeText, stepMatch, stepRange, stepSkillsOf, type MySteps, type StepMatch } from "./steps";

type RunSkill = "sprint" | "middle" | "distance" | "ultra";
export type SkillKey = "hiking" | RunSkill | "cycling" | "swimming" | "skiing" | "climbing";

/** What a skill's sport looks like everywhere; a new sport adds one entry. */
export const SPORTS = {
  hike: { emoji: "🥾", bar: "bg-emerald-600 dark:bg-emerald-500", edge: "border-l-emerald-600 dark:border-l-emerald-500" },
  run: { emoji: "🏃", bar: "bg-sky-600 dark:bg-sky-500", edge: "border-l-sky-600 dark:border-l-sky-500" },
  bike: { emoji: "🚴", bar: "bg-amber-600 dark:bg-amber-500", edge: "border-l-amber-600 dark:border-l-amber-500" },
  swim: { emoji: "🏊", bar: "bg-teal-600 dark:bg-teal-500", edge: "border-l-teal-600 dark:border-l-teal-500" },
  ski: { emoji: "🎿", bar: "bg-indigo-600 dark:bg-indigo-500", edge: "border-l-indigo-600 dark:border-l-indigo-500" },
  climb: { emoji: "🧗", bar: "bg-rose-600 dark:bg-rose-500", edge: "border-l-rose-600 dark:border-l-rose-500" },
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
  /** What the level can't tell you. */
  note?: string;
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
  {
    key: "cycling",
    sport: "bike",
    name: "Cycling",
    covers: "Your biggest ride, on roads or gravel",
    find: "Log your biggest ride.",
    train: "Make your longest ride a little longer or hillier each week, mostly at a pace you can talk through.",
    note: "Technical mountain-bike trails take skills this doesn’t measure.",
  },
  {
    key: "swimming",
    sport: "swim",
    name: "Swimming",
    covers: "Your best pace in a pool, over 100 m or more",
    find: "Time a hard swim, such as 400 m or 500 yards.",
    train: "Swim two or three times a week: short repeats at good form, plus one longer steady swim.",
    note: "Open water is different: cold, currents and waves aren’t in this level.",
  },
  {
    key: "skiing",
    sport: "ski",
    name: "Cross-country skiing",
    covers: "Your best pace over 5 km or more",
    find: "Time a ski of 5 km or more.",
    train: "Mostly easy skiing or running you can talk through, plus one harder session a week.",
    note: "Snow changes times a lot, so one result says less than it does for a run.",
  },
  {
    key: "climbing",
    sport: "climb",
    name: "Climbing",
    covers: "Your hardest roped route with no falls and no rests on the rope",
    find: "Log your hardest clean route.",
    train: "Climb two or three times a week, mostly routes just below your limit.",
  },
];
export const skillFor = (key: SkillKey): Skill => SKILLS.find((s) => s.key === key)!;

export type LevelResult = {
  id: string;
  kind: CardioType | "climb";
  /** YYYY-MM-DD */
  date: string;
  /** 0 for a climb. */
  distanceM: number;
  timeSec: number | null;
  climbM: number | null;
  packKg: number | null;
  source: "manual" | "workout" | "adventure";
  /** Climbs only: 5.4 to 5.15d. */
  grade: string | null;
  /** A rough answer from memory, or a climb in a gym, where grades vary. */
  estimated: boolean;
  label: string | null;
  adventureId: string | null;
};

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
export function runSkill(distanceM: number): RunSkill | null {
  if (distanceM < MIN_RUN_M) return null;
  if (distanceM <= 210) return "sprint";
  if (distanceM <= 1700) return "middle";
  if (distanceM <= 43000) return "distance";
  return "ultra";
}

export function fasterThanRecord(distanceM: number, timeSec: number): boolean {
  return distanceM >= MIN_RUN_M && timeSec < recordTime(distanceM);
}

/** A time nobody has done: a typing mistake. */
export function impossible(kind: CardioType, distanceM: number, timeSec: number): boolean {
  if (kind === "bike") return tooFastRide(distanceM, timeSec);
  if (kind === "swim") return tooFastSwim(distanceM, timeSec);
  if (kind === "ski") return tooFastSki(distanceM, timeSec);
  return fasterThanRecord(distanceM, timeSec);
}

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

/** When pace held a hike or ride back: the level its size alone is worth, and
 *  the time that would have earned it. Null when pace cost nothing. */
export function heldBackByPace(o: Outing, key: "hiking" | "cycling"): { level: number; underSec: number } | null {
  const ride = key === "cycling";
  const own = ride ? rideLevel(o) : hikeLevel(o);
  const e = ride ? rideKm(o) : effortKm(o);
  const level = Math.floor((ride ? rideEffortLevel(e) : effortLevel(e)) + 1e-6);
  if (own === null || Math.floor(own + 1e-6) >= level) return null;
  return { level, underSec: Math.floor((e / (ride ? ridePace(e) : expectedPace(e))) * 3600) };
}

export function hikeLevel(o: Outing): number | null {
  if (!(o.distanceM > 0)) return null;
  if (o.timeSec && fasterThanRecord(o.distanceM, o.timeSec)) return null;
  return effortLevel(countedEffort(o));
}

const effortForLevel = (level: number): number => logInverse(HIKE, level);

// ---- A skill's level from everything logged --------------------------------------

/** Results older than this no longer set the current level. */
export const CURRENT_DAYS = 365;

export function resultLevel(r: LevelResult, key: SkillKey): number | null {
  switch (r.kind) {
    case "hike":
      return key === "hiking" ? hikeLevel(r) : null;
    case "run":
      // Every run also counts as a hike; a hike never counts as a run.
      if (key === "hiking") return hikeLevel({ ...r, packKg: null });
      return runSkill(r.distanceM) === key ? runLevel(r.distanceM, r.timeSec) : null;
    case "bike":
      return key === "cycling" ? rideLevel(r) : null;
    // Adventures are open water and mountains, not a timed pool or course.
    case "swim":
      return key === "swimming" && r.source !== "adventure" ? swimLevel(r.distanceM, r.timeSec) : null;
    case "ski":
      return key === "skiing" && r.source !== "adventure" ? skiLevel(r.distanceM, r.timeSec) : null;
    case "climb":
      return key === "climbing" ? gradeLevel(r.grade) : null;
  }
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

const SHOWN_AT: Record<RunSkill, [number, string]> = {
  sprint: [200, "200 m"],
  middle: [1609.344, "Mile"],
  distance: [5000, "5K"],
  ultra: [50000, "50K"],
};

/** Distance with climb, rounded up so doing what it says really reaches the level. */
function bigDay(distanceM: number, climbM: number, u: DistUnit): string {
  const step = u === "mi" ? 100 * 0.3048 : 10;
  const dist = u === "mi" ? distanceM / 1609.344 : distanceM / 1000;
  return `${Math.ceil(dist * 10) / 10} ${u} with ${formatClimb(Math.ceil(climbM / step) * step, u)} of climbing`;
}

/** What a level means in plain terms, rounded so it really reaches the level: "5K in 20:58", "14.8 mi with 3,300 ft of climbing". */
export function levelMeaning(key: SkillKey, level: number, u: DistUnit): string {
  const timed = (name: string, sec: number) => `${name} in ${formatClock(Math.floor(sec))}`;
  switch (key) {
    case "hiking": {
      const e = effortForLevel(level);
      return bigDay(e * 700, e * 30, u);
    }
    case "cycling": {
      const e = rideForLevel(level);
      return bigDay(e * 920, e * 10, u);
    }
    case "swimming":
      return u === "mi" ? timed("500 yards", swimTimeForLevel(457.2, level)) : timed("400 m", swimTimeForLevel(400, level));
    case "skiing":
      return timed("10 km", skiTimeForLevel(10000, level));
    case "climbing":
      return `${gradeForLevel(level)}, clean`;
    default: {
      const [m, name] = SHOWN_AT[key];
      return timed(name, timeForLevel(m, level));
    }
  }
}

export const SKILL_NAME = Object.fromEntries(SKILLS.map((s) => [s.key, s.name])) as Record<SkillKey, string>;
export { GRADES };
export const isSkillKey = (v: unknown): v is SkillKey => SKILLS.some((s) => s.key === v);

/** "About 9.2 mi with 2,100 ft of climbing in a day." / "About a 5K in 25:00." */
export function levelInPlainWords(key: SkillKey, level: number, u: DistUnit): string {
  const m = levelMeaning(key, level, u);
  if (key === "hiking" || key === "cycling") return `About ${m} in a day.`;
  if (key === "climbing") return `About ${gradeForLevel(level)} with no falls.`;
  if (key === "swimming" || key === "skiing") return `About ${m}.`;
  return `About a ${m.charAt(0).toLowerCase()}${m.slice(1)}.`;
}

/** The viewer's whole level per skill; null where nothing counts yet. */
export type MyLevels = Record<SkillKey, number | null>;
export function levelsFrom(results: LevelResult[], today: string): MyLevels {
  return Object.fromEntries(
    SKILLS.map((s) => [s.key, standing(results, s.key, today)?.level ?? null])
  ) as MyLevels;
}

// ---- Predicting an adventure -------------------------------------------------------

/** Adventures whose distance and climb alone say how hard they are. */
export type LeveledKind = "hike" | "run" | "bike";
export const hasLevel = (c: string): c is LeveledKind => c === "hike" || c === "run" || c === "bike";
/** Types that say how hard they are better than Beginner to Expert does; a dive goes by its certificate. */
export const ownScale = (c: string): boolean =>
  hasLevel(c) || stepSkillsOf(c).length > 0 || c === "dive" || c === "skydive";
/** The skill an adventure's size is given in. Runs use hiking's: both are days on foot. */
export const skillOfKind = (k: LeveledKind): "hiking" | "cycling" => (k === "bike" ? "cycling" : "hiking");
/** Distance and climb as one number, on that skill's scale. */
export const effortOf = (k: LeveledKind, o: Omit<Outing, "timeSec">): number => (k === "bike" ? rideKm(o) : effortKm(o));

export type Capacity = { level: number | null; effortPerHour: number | null };
/** What the viewer can do. Runs and skis are kept apart from hikes. */
export type Fitness = Record<LeveledKind | "ski", Capacity> & {
  climb: { level: number | null; grade: string | null };
  /** The longest swim in the last year, and the usual pace. */
  swim: { longestM: number | null; secPerM: number | null };
  /** Skills with steps instead of a number (steps.ts). */
  steps: MySteps;
};

const median = (xs: number[]): number | null => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length === 0 ? null : s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** A ski as a day on foot: about 1.5 km of gliding costs as much as 1 km of walking. */
const skiEffortKm = (o: { distanceM: number; climbM: number | null }): number =>
  effortKm({ distanceM: o.distanceM / 1.5, climbM: o.climbM, packKg: null });

function capacity(kind: LeveledKind, results: LevelResult[], today: string): Capacity {
  const skill = skillOfKind(kind);
  const paces = results
    .filter((r) => r.timeSec && resultLevel(r, skill) !== null)
    .filter((r) => dayNumber(today) - dayNumber(r.date) <= CURRENT_DAYS)
    .filter((r) => effortOf(kind, r) >= (kind === "bike" ? 8 : 3))
    .map((r) => effortOf(kind, r) / ((r.timeSec as number) / 3600));
  return { level: standing(results, skill, today)?.level ?? null, effortPerHour: median(paces) };
}

export function fitnessFrom(results: LevelResult[], today: string, steps: MySteps = {}): Fitness {
  const runs = results.filter((r) => r.kind === "run");
  const hikes = results.filter((r) => r.kind === "hike");
  const recent = (kind: LevelResult["kind"]) =>
    results.filter((r) => r.kind === kind && dayNumber(today) - dayNumber(r.date) <= CURRENT_DAYS);
  const skis = recent("ski");
  const swims = recent("swim");
  const climbs = standing(results, "climbing", today);
  const climb = climbs && climbs.state !== "old" ? climbs : null;
  return {
    // Running pace says nothing about hiking time, so use hikes only for it.
    hike: {
      level: capacity("hike", results, today).level,
      effortPerHour: capacity("hike", hikes, today).effortPerHour,
    },
    run: capacity("run", runs, today),
    bike: capacity("bike", results, today),
    ski: {
      level: skis.length ? Math.floor(effortLevel(Math.max(...skis.map(skiEffortKm))) + 1e-6) : null,
      effortPerHour: median(skis.flatMap((r) => (r.timeSec ? [skiEffortKm(r) / (r.timeSec / 3600)] : []))),
    },
    climb: { level: climb?.level ?? null, grade: climb?.from.grade ?? null },
    swim: {
      longestM: swims.length ? Math.max(...swims.map((r) => r.distanceM)) : null,
      secPerM: median(swims.flatMap((r) => (r.timeSec ? [r.timeSec / r.distanceM] : []))),
    },
    steps,
  };
}

/** The biggest day on foot in the last year, as effort km. */
export function biggestDay(results: LevelResult[], today: string): number | null {
  const recent = results
    .filter((r) => (r.kind === "run" || r.kind === "hike") && dayNumber(today) - dayNumber(r.date) <= CURRENT_DAYS)
    .map(countedEffort);
  return recent.length ? Math.max(...recent) : null;
}

export type Verdict = "ready" | "stretch" | "not_yet";
export const VERDICT_LABEL: Record<Verdict, string> = {
  ready: "Ready",
  stretch: "Stretch",
  not_yet: "Not yet",
};

export type Outlook = {
  kind: LeveledKind | "ski" | "climb" | "swim" | "steps";
  /** What the levels are in; a swim is compared by distance alone. */
  skill: SkillKey | null;
  needs: number | null;
  mine: number | null;
  /** Climbs: the grade, and the hardest one the viewer has climbed clean. */
  grade?: { needs: string; mine: string | null };
  /** Climbs with a distance: the walk in and out as a day on foot. */
  approach?: { needs: number; mine: number | null };
  /** Swims: the viewer's longest in the last year, in metres. */
  longestM?: number | null;
  /** Ski areas, surf spots, rivers and mountain bike trails: the steps it offers. */
  steps?: StepMatch;
  verdict: Verdict | null;
  /** At the viewer's usual pace; null when unknown or more than one day. */
  expectedSec: number | null;
};

const verdictOf = (needs: number, mine: number | null): Verdict | null =>
  mine === null ? null : needs - mine <= 3 ? "ready" : needs - mine <= 12 ? "stretch" : "not_yet";
const HARDER: Verdict[] = ["ready", "stretch", "not_yet"];
/** The harder part decides; one unknown part leaves it open unless the other is already too much. */
const worse = (a: Verdict | null, b: Verdict | null): Verdict | null =>
  a && b ? HARDER[Math.max(HARDER.indexOf(a), HARDER.indexOf(b))] : (a ?? b) === "not_yet" ? "not_yet" : null;

export type Sized = {
  category: string;
  distanceKm: number | null;
  elevationGainM: number | null;
  estDurationMinutes: number | null;
  climbGrade?: string | null;
  skillMin?: number | null;
  skillMax?: number | null;
};

/** How an adventure compares with what the viewer has done. Null when its kind
 *  can't be compared or its distance or grade isn't known. Never terrain. */
export function outlook(a: Sized, fitness: Fitness): Outlook | null {
  const steps = stepMatch(a, fitness.steps);
  if (!steps) return sized(a, fitness);
  // A rated mountain bike trail takes the legs and the riding.
  const legs = sized(a, fitness);
  if (legs) return { ...legs, steps, verdict: worse(legs.verdict, steps.verdict) };
  return { kind: "steps", skill: null, needs: null, mine: null, steps, verdict: steps.verdict, expectedSec: null };
}

/** The part that comes from distance, climb and grade. */
function sized(a: Sized, fitness: Fitness): Outlook | null {
  const days = Math.max(1, Math.ceil((a.estDurationMinutes ?? 0) / 1440));
  if (a.category === "climb") {
    const needs = gradeLevel(a.climbGrade ?? null);
    if (needs === null) return null;
    const me = fitness.climb;
    const walk = a.distanceKm ? sized({ ...a, category: "hike" }, fitness) : null;
    const clean = verdictOf(needs, me.level);
    return {
      kind: "climb",
      skill: "climbing",
      needs: Math.floor(needs + 1e-6),
      mine: me.level,
      grade: { needs: a.climbGrade!, mine: me.grade },
      approach: walk ? { needs: walk.needs!, mine: walk.mine } : undefined,
      verdict: walk ? worse(clean, walk.verdict) : clean,
      expectedSec: null,
    };
  }
  if (!a.distanceKm) return null;
  const distanceM = a.distanceKm * 1000;
  if (a.category === "swim") {
    const { longestM, secPerM } = fitness.swim;
    const share = longestM ? distanceM / days / longestM : null;
    return {
      kind: "swim",
      skill: null,
      needs: null,
      mine: null,
      longestM,
      // Four fifths of the way there is close enough; past double is a new kind of day.
      verdict: share === null ? null : share <= 1.25 ? "ready" : share <= 2 ? "stretch" : "not_yet",
      expectedSec: days === 1 && secPerM ? distanceM * secPerM : null,
    };
  }
  if (a.category !== "ski" && !hasLevel(a.category)) return null;
  const me = fitness[a.category];
  const size = { distanceM, climbM: a.elevationGainM, packKg: null };
  const total = a.category === "ski" ? skiEffortKm(size) : effortOf(a.category, size);
  const needs = Math.round((a.category === "bike" ? rideEffortLevel : effortLevel)(total / days));
  return {
    kind: a.category,
    skill: a.category === "bike" ? "cycling" : "hiking",
    needs,
    mine: me.level,
    verdict: verdictOf(needs, me.level),
    expectedSec: days === 1 && me.effortPerHour ? (total / me.effortPerHour) * 3600 : null,
  };
}

/** For a card: "Hiking 35", "5.10a", "Class III", "Cycling 30, blue trails". Null when there's nothing short to say. */
export function outlookChip(o: Outlook): string | null {
  const size = o.grade ? o.grade.needs : o.skill && o.needs !== null ? `${SKILL_NAME[o.skill]} ${o.needs}` : null;
  if (!o.steps) return size;
  const { skill, min, max } = o.steps;
  return size ? `${size}, ${rangeText(skill, min, max)}` : stepRange(skill, min, max);
}
