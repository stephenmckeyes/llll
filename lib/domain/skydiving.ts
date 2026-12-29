// ---------------------------------------------------------------------------
// Skydiving is the one skill without a number from 1 to 99 (the user's call):
// a license, a jump count and freefall time already say it. Pure, tested.
// Minimums: USPA Skydiver's Information Manual, chapter 3-1 (docs/LEVELS.md).
// ---------------------------------------------------------------------------

export const LICENSES = ["A", "B", "C", "D"] as const;
export type License = (typeof LICENSES)[number];

export const LICENSE_NEEDS: Record<License, { jumps: number; freefallSec: number }> = {
  A: { jumps: 25, freefallSec: 0 },
  B: { jumps: 50, freefallSec: 30 * 60 },
  C: { jumps: 200, freefallSec: 60 * 60 },
  D: { jumps: 500, freefallSec: 3 * 3600 },
};

export type Skydive = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  jumps: number;
  freefallSec: number;
  /** Earned with this entry. */
  license: License | null;
  /** The drop zone, when it came from an adventure. */
  place: string | null;
  adventureId: string | null;
};

export type SkydiveRecord = {
  license: License | null;
  jumps: number;
  freefallSec: number;
  next: License | null;
};

/** Everything added up. Null = never jumped. */
export function skydiveRecord(log: Skydive[]): SkydiveRecord | null {
  if (log.length === 0) return null;
  const best = Math.max(...log.map((e) => (e.license ? LICENSES.indexOf(e.license) : -1)));
  return {
    license: LICENSES[best] ?? null,
    jumps: log.reduce((n, e) => n + e.jumps, 0),
    freefallSec: log.reduce((n, e) => n + e.freefallSec, 0),
    next: LICENSES[best + 1] ?? null,
  };
}

const many = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
export const formatJumps = (n: number): string => many(n, "jump");

/** "45 sec", "12 min", "1 h 5 min". */
export function formatFreefall(sec: number): string {
  if (sec < 60) return `${Math.round(sec)} sec`;
  const min = Math.floor(sec / 60);
  const h = Math.floor(min / 60);
  return h ? `${h.toLocaleString("en-US")} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`;
}

/** "B license, 62 jumps, 41 min of freefall" */
export function describeRecord(r: SkydiveRecord): string {
  return [
    r.license ? `${r.license} license` : null,
    r.jumps ? formatJumps(r.jumps) : null,
    r.freefallSec ? `${formatFreefall(r.freefallSec)} of freefall` : null,
  ]
    .filter(Boolean)
    .join(", ");
}
