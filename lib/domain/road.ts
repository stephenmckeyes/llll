// "Road to ___": a short list of easier adventures that builds up to a big one.
// Suggested from the catalog: the day gets bigger in even steps, and each kind of
// terrain on the goal is met on something easier first. An adventure's own
// prerequisites always come first in the picking. Suggestions, never locks.

import { haversineKm, type Adventure } from "./adventures";
import { effortKm } from "./levels";
import { TERRAIN_KEYS, type Terrain, type TerrainKey } from "./terrain";

export const MAX_ROAD_STEPS = 5;
/** Each day at most about this much bigger than the last. */
const GROWTH = 1.5;
const NEAR_KM = 150;

export type RoadCandidate = {
  id: string;
  lat: number;
  lng: number;
  /** From effortKm(): one day's distance + climb. null = not known. */
  effort: number | null;
  /** null = not checked. */
  terrain: Terrain | null;
  done: boolean;
  prerequisites: string[];
};

export function roadCandidate(a: Adventure, terrain: Terrain | null | undefined): RoadCandidate {
  const onFoot = (a.category === "hike" || a.category === "run") && a.distanceKm;
  const days = Math.max(1, Math.ceil((a.estDurationMinutes ?? 0) / 1440));
  return {
    id: a.id,
    lat: a.lat,
    lng: a.lng,
    effort: onFoot ? effortKm({ distanceM: a.distanceKm! * 1000, climbM: a.elevationGainM, packKg: null }) / days : null,
    terrain: terrain ?? null,
    done: !!a.doneOn,
    prerequisites: a.prerequisites.map((p) => p.id),
  };
}

export type Road = {
  /** Easiest first, without the goal itself. */
  steps: string[];
  /** Terrain on the goal that no step on the road prepares for. */
  gaps: TerrainKey[];
};

export function roadTo(
  goal: RoadCandidate,
  catalog: RoadCandidate[],
  me: { effort: number | null; terrain: Terrain }
): Road {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const picked = new Map<string, RoadCandidate>();
  for (const id of goal.prerequisites) {
    const c = byId.get(id);
    if (c && c.id !== goal.id && picked.size < MAX_ROAD_STEPS) picked.set(c.id, c);
  }
  // Easier than the goal in every way we know of, and close enough to get to.
  const pool = catalog.filter(
    (c) =>
      c.id !== goal.id &&
      !c.done &&
      !c.prerequisites.includes(goal.id) &&
      c.effort !== null &&
      goal.effort !== null &&
      c.effort < goal.effort * 0.95 &&
      haversineKm(goal, c) <= NEAR_KM &&
      (!c.terrain || TERRAIN_KEYS.every((k) => c.terrain![k] <= Math.max(goal.terrain?.[k] ?? 0, me.terrain[k])))
  );

  // 1. Terrain the goal has and you haven't met: the easiest place to meet it.
  const need = TERRAIN_KEYS.filter((k) => goal.terrain && goal.terrain[k] > me.terrain[k]);
  const met = (k: TerrainKey) => [...picked.values()].some((c) => (c.terrain?.[k] ?? 0) > me.terrain[k]);
  for (const k of need) {
    if (picked.size >= MAX_ROAD_STEPS || met(k)) continue;
    const best = pool
      .filter((c) => !picked.has(c.id) && (c.terrain?.[k] ?? 0) > me.terrain[k])
      .sort((a, b) => a.terrain![k] - b.terrain![k] || a.effort! - b.effort!)[0];
    if (best) picked.set(best.id, best);
  }

  // 2. Bigger and bigger days, from what you've done up to the goal.
  if (goal.effort !== null) {
    const from = Math.max(me.effort ?? 5, 5);
    const jumps = Math.ceil(Math.log(goal.effort / from) / Math.log(GROWTH));
    const rungs = Math.min(Math.max(jumps - 1, 0), MAX_ROAD_STEPS);
    for (let i = 1; i <= rungs && picked.size < MAX_ROAD_STEPS; i++) {
      const want = from * Math.pow(goal.effort / from, i / (rungs + 1));
      const off = (c: RoadCandidate) => Math.abs(Math.log(c.effort! / want));
      if ([...picked.values()].some((c) => c.effort !== null && off(c) < 0.15)) continue;
      const best = pool.filter((c) => !picked.has(c.id) && off(c) < 0.3).sort((a, b) => off(a) - off(b))[0];
      if (best) picked.set(best.id, best);
    }
  }

  const steps = [...picked.values()].sort((a, b) => (a.effort ?? 0) - (b.effort ?? 0));
  return { steps: steps.map((c) => c.id), gaps: need.filter((k) => !met(k)) };
}
