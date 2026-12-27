// Terrain challenges: the parts of an outing that fitness can't cover, each in
// three steps. People who did the outing check its terrain; nobody having
// checked is its own state ("Terrain not checked"), never "none".
// When checks disagree the harder answer is shown until an admin settles it.
// Recommendations only: nothing here ever locks an adventure.

import { z } from "zod";

export const TERRAIN = [
  {
    key: "scramble",
    name: "Climbing",
    steps: ["Hands now and then", "Hands most of the way", "A fall would be serious"],
  },
  {
    key: "exposure",
    name: "Cliffs and steep drops",
    steps: ["A short stretch", "Long stretches", "Narrow ridge, drops on both sides"],
  },
  {
    key: "river",
    name: "River crossing",
    steps: ["Ankle deep and calm", "Up to the knee", "Fast, or deeper than the knee"],
  },
  {
    key: "snow",
    name: "Snow and ice",
    steps: ["Patches you can step around", "Traction needed", "Ice axe needed"],
  },
  {
    key: "altitude",
    name: "High altitude",
    steps: ["Above 8,000 ft", "Above 11,000 ft", "Above 14,000 ft"],
  },
] as const;

export type TerrainKey = (typeof TERRAIN)[number]["key"];
export type TerrainStep = 0 | 1 | 2 | 3;
export type Terrain = Record<TerrainKey, TerrainStep>;
export const TERRAIN_KEYS = TERRAIN.map((t) => t.key) as TerrainKey[];

const step = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
/** Every question answered: "none" has to be said, not assumed. */
export const terrainSchema = z.object({
  scramble: step,
  exposure: step,
  river: step,
  snow: step,
  altitude: step,
});

export const NO_TERRAIN: Terrain = { scramble: 0, exposure: 0, river: 0, snow: 0, altitude: 0 };

export function parseTerrain(raw: unknown): Terrain | null {
  const r = terrainSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export type TerrainCheck = {
  userId: string;
  terrain: Terrain;
  /** ISO timestamp of the check. */
  at: string;
};

export type TerrainState = {
  /** null = nobody has checked. */
  terrain: Terrain | null;
  /** People who checked (after the admin's answer, if there is one). */
  people: number;
  settled: boolean;
  disputed: TerrainKey[];
};

/** Combine an admin's answer and people's checks. An admin's answer replaces
 *  every earlier check; later ones that differ reopen the question. */
export function terrainState(
  settled: { terrain: Terrain; at: string } | null,
  checks: TerrainCheck[]
): TerrainState {
  const latest = new Map<string, TerrainCheck>();
  for (const c of checks) {
    if (settled && c.at <= settled.at) continue;
    const had = latest.get(c.userId);
    if (!had || had.at < c.at) latest.set(c.userId, c);
  }
  const answers = [...latest.values()].map((c) => c.terrain);
  if (settled) answers.unshift(settled.terrain);
  if (answers.length === 0) return { terrain: null, people: 0, settled: false, disputed: [] };
  const terrain = { ...NO_TERRAIN };
  const disputed: TerrainKey[] = [];
  for (const k of TERRAIN_KEYS) {
    terrain[k] = Math.max(...answers.map((a) => a[k])) as TerrainStep;
    if (answers.some((a) => a[k] !== terrain[k])) disputed.push(k);
  }
  return { terrain, people: latest.size, settled: !!settled, disputed };
}

export type TerrainItem = {
  key: TerrainKey;
  name: string;
  step: TerrainStep;
  text: string;
  /** Harder than anything the viewer has done. */
  beyond: boolean;
};

/** What's there, worst first; anything new to the viewer comes before the rest. */
export function terrainItems(t: Terrain, mine: Terrain): TerrainItem[] {
  return TERRAIN.filter((d) => t[d.key] > 0)
    .map((d) => ({
      key: d.key,
      name: d.name,
      step: t[d.key],
      text: d.steps[t[d.key] - 1],
      beyond: t[d.key] > mine[d.key],
    }))
    .sort((a, b) => Number(b.beyond) - Number(a.beyond) || b.step - a.step);
}

/** The hardest of each kind across everything done. */
export function hardest(all: Array<Terrain | null>): Terrain {
  const out = { ...NO_TERRAIN };
  for (const t of all)
    if (t) for (const k of TERRAIN_KEYS) if (t[k] > out[k]) out[k] = t[k];
  return out;
}
