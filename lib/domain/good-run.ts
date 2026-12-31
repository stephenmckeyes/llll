// ---------------------------------------------------------------------------
// Hiking trails that are good runs too: worked out from what the trail is, never
// saved, so a corrected distance or a new terrain check changes the answer.
// The Run filter in Adventures shows them next to the runs.
// ---------------------------------------------------------------------------

import type { Adventure } from "./adventures";
import type { Terrain } from "./terrain";

/** Climbing per mile of the whole outing. Steeper than this is mostly walking. */
const MAX_FT_PER_MILE = 400;
const MAX_M_PER_KM = MAX_FT_PER_MILE / 5.28;
/** Shorter is a stroll to a view. A mile, less what rounding takes off. */
const MIN_KM = 1.6;

// Words in a trail's own notes that mean hands, not legs.
const ROUGH = /\bscrambl|\bladders?\b|\bhands\b|\bsteep drops\b|\bbare rock\b|\bsteep and rocky\b/gi;
const NOT = /\b(no|not|without|never)( any| a)?\s+$/i;
const roughNotes = (text: string | null) =>
  [...(text ?? "").matchAll(ROUGH)].some((m) => !NOT.test(text!.slice(0, m.index)));

/** Terrain people have checked: no hands, no long drops, dry feet or nearly, no ice. */
const roughTerrain = (t: Terrain) => t.scramble > 0 || t.exposure > 1 || t.river > 1 || t.snow > 1;

type Trail = Pick<Adventure, "category" | "description" | "distanceKm" | "elevationGainM" | "estDurationMinutes">;

/** `terrain` is what people checked; nobody having checked goes by the notes alone. */
export function goodRun(a: Trail, terrain?: Terrain | null): boolean {
  if (a.category !== "hike" || a.distanceKm === null || a.elevationGainM === null) return false;
  if (a.distanceKm < MIN_KM || (a.estDurationMinutes ?? 0) > 1440) return false;
  if (a.elevationGainM / a.distanceKm > MAX_M_PER_KM) return false;
  return !roughNotes(a.description) && !(terrain && roughTerrain(terrain));
}

/** The trail as a run, so its time, level and calendar entry are a run's. The pace is
 *  the one runs are imported with (scripts/import-trails.mjs). */
export function asRun<T extends Pick<Adventure, "category" | "distanceKm" | "elevationGainM" | "estDurationMinutes">>(a: T) {
  const hours = ((a.distanceKm ?? 0) + (a.elevationGainM ?? 0) / 100) / 8.5;
  return { ...a, category: "run" as const, trailRun: true as const, estDurationMinutes: Math.max(30, Math.round(hours * 2) * 30) };
}
