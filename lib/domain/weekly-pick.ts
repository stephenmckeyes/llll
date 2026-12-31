// The one adventure at the end of a week's review (migration 0129): near the person's
// saved city, at their level or a step past it, and never one they've been offered
// or done. The same week always gives the same one.

import { haversineKm, unmetPrereqs, type Adventure } from "./adventures";
import type { City } from "./city";
import { hasLevel, outlook, type Fitness } from "./levels";
import { atMyStep } from "./steps";
import { TERRAIN_KEYS, type Terrain } from "./terrain";

/** A day trip, then a long one. */
const NEAR_KM = [120, 250];
/** Which one of the closest it is depends on the week, so it isn't always the next one down the road. */
const CLOSEST = 20;
/** Every fourth week is something to build up to. */
const REACH_EVERY = 4;
/** In the cold months, hills this big are for people who know them. */
const COLD_CLIMB_M = 300;

/** ready = at their level; reach = a step past it; easy = their level isn't known, so something gentle. */
export type PickFit = "ready" | "reach" | "easy";
export type WeeklyPick = { id: string; km: number; fit: PickFit };

type Candidate = Pick<
  Adventure,
  | "id" | "lat" | "lng" | "status" | "category" | "doneOn" | "prerequisites" | "certificates" | "skillLevel"
  | "distanceKm" | "elevationGainM" | "estDurationMinutes" | "climbGrade" | "skillMin" | "skillMax" | "hazardReports"
>;

/** November to April up north, May to October down south, outside the warm middle. */
export function isColdSeason(day: string, lat: number): boolean {
  if (Math.abs(lat) < 37) return false;
  const month = Number(day.slice(5, 7));
  return (month <= 4 || month >= 11) === lat > 0;
}

/** Whether it makes sense at this time of year. Only a rough guide: nobody has said when each is open. */
export function inSeason(a: Pick<Candidate, "category" | "lat" | "elevationGainM">, day: string, terrain: Terrain | null): boolean {
  const cold = isColdSeason(day, a.lat);
  if (a.category === "downhill" || a.category === "ski") return cold;
  if (!cold) return true;
  if (terrain && (terrain.snow > 0 || terrain.exposure > 1 || terrain.scramble > 1 || terrain.river > 0)) return false;
  if (a.category === "hike" || a.category === "run") return (a.elevationGainM ?? COLD_CLIMB_M + 1) <= COLD_CLIMB_M;
  return a.category === "scenic" || a.category === "wildlife";
}

function fitOf(a: Candidate, fitness: Fitness, terrain: Terrain | null, met: Terrain): PickFit | null {
  // Ground a step harder than they've been on is a reach; two is too much to suggest.
  const over = terrain ? Math.max(...TERRAIN_KEYS.map((k) => terrain[k] - Math.max(1, met[k]))) : 0;
  if (over > 1) return null;
  const size = outlook(a, fitness);
  if (size?.verdict === "not_yet") return null;
  if (size?.verdict === "stretch" || (size?.verdict && over === 1)) return "reach";
  if (size?.verdict === "ready") return !size.steps || atMyStep(size.steps) ? "ready" : null;
  if (over > 0 || a.skillLevel !== "beginner") return null;
  // Nothing logged to compare with: short and gentle, or no effort to speak of.
  if (hasLevel(a.category)) return (a.distanceKm ?? 99) <= 8 && (a.elevationGainM ?? 0) <= COLD_CLIMB_M ? "easy" : null;
  return a.category === "scenic" || a.category === "wildlife" ? "easy" : null;
}

/** A small steady number from some text (FNV-1a). */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function weeklyPick({
  adventures,
  terrainOf,
  met,
  offered,
  held,
  city,
  fitness,
  day,
  week,
  seed,
}: {
  adventures: readonly Candidate[];
  /** What people found there; null = nobody has checked. */
  terrainOf: (id: string) => Terrain | null;
  /** The hardest of each the person has been on. */
  met: Terrain;
  /** Offered in earlier weeks. */
  offered: ReadonlySet<string>;
  /** Whether they hold a certificate. */
  held: (certificate: string) => boolean;
  city: City;
  fitness: Fitness;
  /** Today, for the season. */
  day: string;
  /** The reviewed week's Monday. */
  week: string;
  /** The person, so two friends don't get the same one. */
  seed: string;
}): WeeklyPick | null {
  const done = new Set(adventures.filter((a) => a.doneOn).map((a) => a.id));
  const all = adventures.flatMap((a) => {
    if (a.status !== "approved" || a.doneOn || offered.has(a.id)) return [];
    if (unmetPrereqs(a, done).length > 0 || !a.certificates.every(held)) return [];
    if (a.hazardReports.some((h) => h.hazards.includes("closed") || h.hazards.includes("avalanche"))) return [];
    const km = haversineKm(city, a);
    if (km > NEAR_KM[NEAR_KM.length - 1]) return [];
    const terrain = terrainOf(a.id);
    const fit = inSeason(a, day, terrain) ? fitOf(a, fitness, terrain, met) : null;
    return fit ? [{ id: a.id, km, fit }] : [];
  });
  const weekNo = Math.floor(Date.parse(`${week}T00:00:00Z`) / (7 * 86_400_000));
  const order: PickFit[] = weekNo % REACH_EVERY === 0 ? ["reach", "ready", "easy"] : ["ready", "easy", "reach"];
  for (const within of NEAR_KM) {
    for (const fit of order) {
      const near = all.filter((c) => c.fit === fit && c.km <= within).sort((a, b) => a.km - b.km || a.id.localeCompare(b.id));
      if (near.length === 0) continue;
      return near.slice(0, CLOSEST).sort((a, b) => hash(seed + week + a.id) - hash(seed + week + b.id))[0];
    }
  }
  return null;
}
