// ---------------------------------------------------------------------------
// Races and organized events (0136, user, Dec 31): the distances people train for by
// name, what someone means when they type one, and which adventures fit it. Pure, tested.
// An adventure with an official website is an event; `races` are the distances it offers.
// ---------------------------------------------------------------------------

import { M_PER_MI } from "./cardio";

export type RaceSport = "run" | "triathlon";
/** The three parts of a triathlon, in meters. */
export type Legs = { swim: number; bike: number; run: number };

const RUNS = [
  { key: "5k", name: "5K", m: 5_000 },
  { key: "10k", name: "10K", m: 10_000 },
  { key: "half", name: "Half marathon", m: 21_097 },
  { key: "marathon", name: "Marathon", m: 42_195 },
  { key: "50k", name: "50K", m: 50_000 },
  { key: "50mi", name: "50 miles", m: 50 * M_PER_MI },
  { key: "100k", name: "100K", m: 100_000 },
  { key: "100mi", name: "100 miles", m: 100 * M_PER_MI },
] as const;
// The usual distances; a race may be a little off.
const TRIS = [
  { key: "tri_sprint", name: "Sprint triathlon", legs: { swim: 750, bike: 20_000, run: 5_000 } },
  { key: "tri_olympic", name: "Olympic triathlon", legs: { swim: 1_500, bike: 40_000, run: 10_000 } },
  { key: "tri_half", name: "70.3 triathlon", legs: { swim: 1_900, bike: 90_000, run: 21_097 } },
  { key: "tri_full", name: "140.6 triathlon", legs: { swim: 3_800, bike: 180_000, run: 42_195 } },
] as const;

export type RunKey = (typeof RUNS)[number]["key"];
export type TriKey = (typeof TRIS)[number]["key"];
export type RaceKey = RunKey | TriKey;
export const TRI_KEYS = TRIS.map((t) => t.key) as [TriKey, ...TriKey[]];
export const RACE_KEYS = [...RUNS.map((r) => r.key), ...TRI_KEYS] as [RaceKey, ...RaceKey[]];

const isRaceKey = (k: unknown): k is RaceKey => (RACE_KEYS as readonly unknown[]).includes(k);
export const isTri = (k: RaceKey): k is TriKey => k.startsWith("tri_");
export const raceName = (k: RaceKey): string => [...RUNS, ...TRIS].find((r) => r.key === k)!.name;
/** In the middle of a sentence: "half marathon", but still "5K". */
export const raceInWords = (k: RaceKey): string => raceName(k).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
export const triLegs = (k: TriKey): Legs => TRIS.find((t) => t.key === k)!.legs;
/** How far a run is, in meters. */
export const raceM = (k: RunKey): number => RUNS.find((r) => r.key === k)!.m;
/** Known ones only, shortest first, no repeats. */
export const cleanRaces = (raw: unknown): RaceKey[] => (Array.isArray(raw) ? RACE_KEYS.filter((k) => raw.includes(k)) : []);

// ---- What they typed -----------------------------------------------------------

/** `keys` = every distance that would fit; one when they were exact. */
export type Asked = { sport: RaceSport; keys: RaceKey[]; exact: RaceKey | null };

const OTHER_SPORT = /\b(bik\w*|cycl\w*|rid(e|ing)|swim\w*|hik\w*|walk\w*|ski\w*|row\w*|paddl\w*|kayak\w*|canoe\w*|climb\w*|read\w*)\b/;
/** Not a race: a mountain in Alaska, and a weekend on the couch. */
const NOT_A_RACE = /\b(mount|mt\.?) marathon\b|\b(movie|film|tv|show|series|netflix|reading|book|game|gaming|dance|study|coding|cooking|baking)s? marathon\b|\bmarathon of\b/;

/** The race someone means, or null when it isn't one. */
export function askedRace(text: string): Asked | null {
  const t = text
    .toLowerCase()
    .replace(/½|\b1\s*[/⁄]\s*2\b|\bone[ -]half\b/g, " half ")
    .replace(/[-–—_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const one = (key: RaceKey): Asked => ({ sport: isTri(key) ? "triathlon" : "run", keys: [key], exact: key });
  if (/\btri(athlons?|s)?\b|\biron ?man\b|\b70\.3\b|\b140\.6\b/.test(t)) {
    if (/\b70\.3\b|\bhalf\b|\bmiddle distance\b/.test(t)) return one("tri_half");
    if (/\b140\.6\b|\biron ?man\b|\bfull\b|\blong distance\b/.test(t)) return one("tri_full");
    if (/\bolympic\b|\bstandard\b/.test(t)) return one("tri_olympic");
    if (/\bsprint\b/.test(t)) return one("tri_sprint");
    return { sport: "triathlon", keys: [...TRI_KEYS], exact: null };
  }
  if (NOT_A_RACE.test(t)) return null;
  if (/\bhalf ?marathons?\b|\b13\.1\b|\bsemi ?marathon\b/.test(t)) return one("half");
  if (/\bmarathons?\b|\b26\.2\b/.test(t)) return one("marathon");
  if (/\bultra ?(marathon)?s?\b/.test(t) && !OTHER_SPORT.test(t) && !/\b\d/.test(t)) return { sport: "run", keys: ["50k", "50mi", "100k", "100mi"], exact: null };
  // A bare number could be anything, so only the usual race distances, and not in another sport.
  if (OTHER_SPORT.test(t)) return null;
  if (/\bhalf\b/.test(t) && /\brun|\brace\b/.test(t)) return one("half");
  const far = t.match(/(?<![$€£\d.,])(\d+) ?(k|km|kilomet\w*|mi|miles?|milers?)\b/);
  if (!far) return null;
  const key = `${far[1]}${far[2].startsWith("k") ? "k" : "mi"}`;
  return isRaceKey(key) ? one(key) : null;
}

// ---- What fits it ----------------------------------------------------------------

export type Raceable = {
  category: string;
  /** A hiking trail that's good to run (good-run.ts). */
  goodRun?: boolean;
  distanceKm: number | null;
  elevationGainM: number | null;
  estDurationMinutes: number | null;
  eventUrl: string | null;
  races: RaceKey[];
};

export const isEvent = (a: Pick<Raceable, "eventUrl">): boolean => a.eventUrl !== null;
/** An official race with one of the distances they asked for. */
export const isRaceFor = (a: Raceable, q: Asked): boolean => isEvent(a) && a.races.some((r) => q.keys.includes(r));

/** A trail or path of about that length that's there any day: close to it, in one day, and
 *  not so steep that it's another kind of thing. */
export function isRouteFor(a: Raceable, q: Asked): boolean {
  if (isEvent(a) || !q.exact || isTri(q.exact) || !(a.category === "run" || a.goodRun)) return false;
  if (!a.distanceKm || (a.estDurationMinutes ?? 0) > 1440) return false;
  const want = raceM(q.exact) / 1000;
  return a.distanceKm >= want * 0.9 && a.distanceKm <= want * 1.2 && (a.elevationGainM ?? 0) / a.distanceKm <= 40;
}

/** "Oct 10, 2027" while it's still to come, else when it usually is. Null when nobody knows. */
export function eventWhen(on: string | null, today: string): string | null {
  if (!on) return null;
  const d = new Date(`${on}T12:00:00`);
  return on >= today
    ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : `usually in ${d.toLocaleDateString("en-US", { month: "long" })}`;
}

/** "chicagomarathon.com", to say where a link goes. */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
