// ---------------------------------------------------------------------------
// Runs, hikes, rides, swims and ski outings: units, formatting and the text-box
// drafts used wherever one is logged (a workout, /levels, an adventure).
// Everything is STORED in metric (metres, seconds, kg); the display unit is only
// a preference. Pool swims use metres or yards.
// ---------------------------------------------------------------------------

export type DistUnit = "km" | "mi";
export const CARDIO_TYPES = ["run", "hike", "bike", "swim", "ski"] as const;
export type CardioType = (typeof CARDIO_TYPES)[number];
/** Minutes for a kilometer at an easy pace, for guessing how long something takes. */
export const EASY_PACE: Record<CardioType, number> = { run: 6.5, hike: 14, bike: 3, swim: 25, ski: 7 };
export const isCardioType = (v: unknown): v is CardioType => (CARDIO_TYPES as readonly unknown[]).includes(v);
/** Climb matters to the level, so it's worth asking for. */
export const hasClimb = (t: CardioType) => t === "run" || t === "hike" || t === "bike";

export const M_PER_MI = 1609.344;
export const M_PER_FT = 0.3048;
export const M_PER_YD = 0.9144;
export const KG_PER_LB = 0.45359237;

export const CARDIO_LIMITS = {
  distanceM: 1_000_000,
  timeSec: 30 * 86400,
  climbM: 20_000,
  packKg: 150,
};

export type Cardio = {
  distanceM: number | null;
  timeSec: number | null;
  climbM: number | null;
  packKg: number | null;
};

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export const toDist = (m: number, u: DistUnit) => (u === "mi" ? m / M_PER_MI : m / 1000);

/** One exercise's own unit, when it isn't the usual one: 200 m sprints among miles. */
export const DIST_IN = ["m", "km", "mi", "yd"] as const;
export type DistIn = (typeof DIST_IN)[number];
const IN: Record<DistIn, { name: string; m: number; digits: number }> = {
  m: { name: "m", m: 1, digits: 0 },
  yd: { name: "yd", m: M_PER_YD, digits: 0 },
  km: { name: "km", m: 1000, digits: 2 },
  mi: { name: "mi", m: M_PER_MI, digits: 2 },
};

/** What a distance is typed in: pools are measured in metres or yards. */
export function distUnitOf(u: DistUnit, type?: CardioType, own?: DistIn | null): { name: string; m: number; digits: number } {
  if (own) return IN[own];
  if (type === "swim") return u === "mi" ? { name: "yd", m: M_PER_YD, digits: 0 } : { name: "m", m: 1, digits: 0 };
  return { name: u, m: u === "mi" ? M_PER_MI : 1000, digits: 2 };
}

/** "5.25 mi", "400 m" (short track distances stay in metres). */
export function formatDist(m: number, u: DistUnit, type?: CardioType, own?: DistIn | null): string {
  if (own) return `${round(m / IN[own].m, IN[own].digits).toLocaleString("en-US")} ${own}`;
  if (type === "swim") {
    const d = distUnitOf(u, type);
    return `${Math.round(m / d.m).toLocaleString("en-US")} ${d.name}`;
  }
  if (m < 1000) return `${Math.round(m)} m`;
  return `${round(toDist(m, u), 2)} ${u}`;
}

export function formatClimb(m: number, u: DistUnit): string {
  return u === "mi"
    ? `${Math.round(m / M_PER_FT).toLocaleString("en-US")} ft`
    : `${Math.round(m).toLocaleString("en-US")} m`;
}

/** 754 → "12:34", 5400 → "1:30:00". */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Minutes per km on foot, per 100 in a pool, and speed on wheels or skis. */
function pace(distanceM: number, timeSec: number, u: DistUnit, type?: CardioType): string | null {
  if (type === "swim") {
    const d = distUnitOf(u, type);
    return distanceM >= 90 ? `${formatClock((timeSec / (distanceM / d.m)) * 100)}/100 ${d.name}` : null;
  }
  if (distanceM < 1000) return null;
  if (type === "bike" || type === "ski")
    return `${round(toDist(distanceM, u) / (timeSec / 3600), 1)} ${u === "mi" ? "mph" : "km/h"}`;
  return `${formatClock(timeSec / toDist(distanceM, u))}/${u}`;
}

/** "5.25 mi · 42:00 · 8:00/mi · 500 ft up · 20 lb pack" */
export function formatCardio(c: Cardio, u: DistUnit, weight: "kg" | "lb", type?: CardioType, own?: DistIn | null): string {
  const parts: string[] = [];
  if (c.distanceM) parts.push(formatDist(c.distanceM, u, type, own));
  if (c.timeSec) {
    parts.push(formatClock(c.timeSec));
    const p = c.distanceM ? pace(c.distanceM, c.timeSec, u, type) : null;
    if (p) parts.push(p);
  }
  if (c.climbM) parts.push(`${formatClimb(c.climbM, u)} up`);
  if (c.packKg)
    parts.push(`${round(weight === "lb" ? c.packKg / KG_PER_LB : c.packKg, 1)} ${weight} pack`);
  return parts.join(" · ");
}

// ---- Text-box drafts ---------------------------------------------------------

export type CardioDraft = {
  dist: string;
  h: string;
  m: string;
  s: string;
  climb: string;
  pack: string;
};

export const BLANK_CARDIO: CardioDraft = { dist: "", h: "", m: "", s: "", climb: "", pack: "" };

export function cardioToDraft(
  c: Partial<Cardio>,
  u: DistUnit,
  weight: "kg" | "lb",
  type?: CardioType,
  own?: DistIn | null
): CardioDraft {
  const t = c.timeSec ?? null;
  const d = distUnitOf(u, type, own);
  return {
    dist: c.distanceM ? String(round(c.distanceM / d.m, d.digits)) : "",
    h: t === null ? "" : String(Math.floor(t / 3600)),
    m: t === null ? "" : String(Math.floor((t % 3600) / 60)),
    s: t === null ? "" : String(t % 60),
    climb: c.climbM ? String(Math.round(u === "mi" ? c.climbM / M_PER_FT : c.climbM)) : "",
    pack: c.packKg ? String(round(weight === "lb" ? c.packKg / KG_PER_LB : c.packKg, 1)) : "",
  };
}

function num(s: string, max: number): number | null {
  const n = s.trim() === "" ? NaN : Number(s.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : null;
}

export function draftTime(d: Pick<CardioDraft, "h" | "m" | "s">): number | null {
  const t = (num(d.h, 9999) ?? 0) * 3600 + (num(d.m, 99999) ?? 0) * 60 + (num(d.s, 99999) ?? 0);
  return t > 0 ? Math.min(Math.round(t), CARDIO_LIMITS.timeSec) : null;
}

export function draftToCardio(
  d: CardioDraft,
  u: DistUnit,
  weight: "kg" | "lb",
  type?: CardioType,
  own?: DistIn | null
): Cardio {
  const dist = num(d.dist, 1e6);
  const climb = num(d.climb, 1e6);
  const pack = num(d.pack, 1e4);
  return {
    distanceM: dist === null ? null : Math.min(round(dist * distUnitOf(u, type, own).m, 1), CARDIO_LIMITS.distanceM),
    timeSec: draftTime(d),
    climbM:
      climb === null
        ? null
        : Math.min(round(u === "mi" ? climb * M_PER_FT : climb, 1), CARDIO_LIMITS.climbM),
    packKg:
      pack === null
        ? null
        : Math.min(round(weight === "lb" ? pack * KG_PER_LB : pack, 2), CARDIO_LIMITS.packKg),
  };
}
