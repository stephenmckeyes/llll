// ---------------------------------------------------------------------------
// Levels for cycling, pool swimming, cross-country skiing and climbing. Where
// the numbers come from, and how sure each one is: docs/SKILL-BASELINES.md.
// Pure, like levels.ts, which puts these next to running and hiking.
// ---------------------------------------------------------------------------

import { clampLevel, linInterp, logInterp, logInverse, swap, type Pt } from "./interp";

type Effort = { distanceM: number; timeSec: number | null; climbM: number | null };

// ---- Cycling: the biggest ride ------------------------------------------------

const RIDE: Pt[] = [[5, 1], [35, 25], [110, 50], [230, 75], [450, 99]];
/** Nobody has ridden faster than this for an hour alone. */
const MAX_RIDE_KMH = 58;

/** Distance + climb as one number, in km of flat riding: a metre up costs about as much as 8 m along. */
export const rideKm = (o: Omit<Effort, "timeSec">): number => (o.distanceM + 8 * (o.climbM ?? 0)) / 1000;

/** The easy pace (effort km/h, stops included) a ride of this size expects. */
export const ridePace = (effort: number): number => logInterp([[35, 14], [110, 18]], effort, true);

export const rideEffortLevel = (effort: number): number => clampLevel(logInterp(RIDE, effort, false));
export const rideForLevel = (level: number): number => logInverse(RIDE, level);

export function rideLevel(o: Effort): number | null {
  if (!(o.distanceM > 0)) return null;
  const e = rideKm(o);
  if (!o.timeSec) return rideEffortLevel(e);
  if (tooFastRide(o.distanceM, o.timeSec)) return null;
  return rideEffortLevel(e * Math.min(1, e / (o.timeSec / 3600) / ridePace(e)));
}

export const tooFastRide = (distanceM: number, timeSec: number): boolean =>
  distanceM / 1000 / (timeSec / 3600) > MAX_RIDE_KMH;

// ---- Swimming: the best pace in a pool ------------------------------------------

// Record seconds in a 50 m pool, frozen as of Dec 2026 so levels never move.
const SWIM_RECORDS: Pt[] = [[100, 46.4], [200, 102], [400, 219.96], [800, 452.12], [1500, 870.67]];
const LOG_SWIM: Pt[] = SWIM_RECORDS.map(([d, t]) => [d, Math.log(t)]);
/** Share of record speed → level. */
const SWIM: Pt[] = [[0.24, 1], [0.438, 25], [0.645, 50], [0.788, 75], [0.928, 99]];
/** 100 yards is 91 m. */
export const MIN_SWIM_M = 90;

const swimRecord = (m: number) => Math.exp(logInterp(LOG_SWIM, m, false));

/** Turns make a short pool faster, so allow for it before calling a time impossible. */
export const tooFastSwim = (distanceM: number, timeSec: number): boolean => timeSec < swimRecord(distanceM) * 0.92;

export function swimLevel(distanceM: number, timeSec: number | null): number | null {
  if (!timeSec || distanceM < MIN_SWIM_M || tooFastSwim(distanceM, timeSec)) return null;
  return clampLevel(linInterp(SWIM, swimRecord(distanceM) / timeSec));
}
export const swimTimeForLevel = (distanceM: number, level: number): number =>
  swimRecord(distanceM) / linInterp(swap(SWIM), level);

// ---- Cross-country skiing: the best pace -----------------------------------------

/** Average km/h of a 50 km race → level. */
const SKI: Pt[] = [[4.2, 1], [9.49, 25], [15, 50], [18.99, 75], [22.73, 99]];
const MAX_SKI_KMH = 28;
export const MIN_SKI_M = 5000;
/** The same effort over 50 km: pace fades a little as races get longer. */
const at50 = (distanceM: number, timeSec: number) => timeSec * (50000 / distanceM) ** 1.06;

export const tooFastSki = (distanceM: number, timeSec: number): boolean =>
  50 / (at50(distanceM, timeSec) / 3600) > MAX_SKI_KMH;

export function skiLevel(distanceM: number, timeSec: number | null): number | null {
  if (!timeSec || distanceM < MIN_SKI_M || tooFastSki(distanceM, timeSec)) return null;
  return clampLevel(linInterp(SKI, 50 / (at50(distanceM, timeSec) / 3600)));
}
export const skiTimeForLevel = (distanceM: number, level: number): number =>
  ((50 / linInterp(swap(SKI), level)) * 3600) / (50000 / distanceM) ** 1.06;

// ---- Climbing: the hardest route, clean ------------------------------------------

/** 5.4 … 5.9, then a–d from 5.10 to 5.15. */
export const GRADES: string[] = [
  ...[4, 5, 6, 7, 8, 9].map((n) => `5.${n}`),
  ...[10, 11, 12, 13, 14, 15].flatMap((n) => ["a", "b", "c", "d"].map((l) => `5.${n}${l}`)),
];
const at = (g: string) => GRADES.indexOf(g);
const CLIMB: Pt[] = [[at("5.4"), 1], [at("5.9"), 25], [at("5.11a"), 50], [at("5.12d"), 75], [at("5.14c"), 99]];

export function gradeLevel(grade: string | null): number | null {
  const i = grade === null ? -1 : at(grade);
  return i < 0 ? null : clampLevel(linInterp(CLIMB, i));
}
/** The easiest grade that reaches a level. */
export const gradeForLevel = (level: number): string =>
  GRADES.find((g) => gradeLevel(g)! >= level - 1e-6) ?? GRADES[GRADES.length - 1];
