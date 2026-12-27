"use server";

// Terrain checks and "Road to ___" (migration 0107). Rules live in the database:
// only people who did an adventure can check it, only admins can settle one.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import {
  hardest,
  NO_TERRAIN,
  parseTerrain,
  terrainState,
  type Terrain,
  type TerrainState,
} from "@/lib/domain/terrain";

type Result = { ok: true } | { error: string };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export type AdventureTerrain = TerrainState & {
  /** The viewer's own check. */
  mine: Terrain | null;
  /** Admins only (else empty): every answer, newest first. */
  answers: Array<{ name: string; at: string; terrain: Terrain; note: string | null }>;
};

export type AdventureRoad = { adventureId: string; steps: string[] };

export type TerrainBundle = {
  byAdventure: Record<string, AdventureTerrain>;
  /** Hardest of each kind you've done, here or elsewhere. */
  done: Terrain;
  roads: AdventureRoad[];
};

type Row = {
  adventure_id: string;
  terrain: unknown;
  at: string;
  settled: boolean;
  mine: boolean;
  name: string | null;
  note: string | null;
};

export async function getTerrainBundle(): Promise<TerrainBundle> {
  const { supabase } = await authed();
  const [rowsRes, elseRes, doneRes, roadRes] = await Promise.all([
    supabase.rpc("get_adventure_terrain"),
    supabase.from("terrain_experience").select("terrain").maybeSingle(),
    supabase.from("adventure_completions").select("adventure_id"),
    supabase.from("adventure_roads").select("adventure_id, steps").order("created_at"),
  ]);
  const grouped = new Map<string, Row[]>();
  for (const r of (rowsRes.data ?? []) as Row[])
    grouped.set(r.adventure_id, [...(grouped.get(r.adventure_id) ?? []), r]);

  const byAdventure: Record<string, AdventureTerrain> = {};
  for (const [id, rows] of grouped) {
    const good = rows.flatMap((r) => {
      const terrain = parseTerrain(r.terrain);
      return terrain ? [{ ...r, terrain }] : [];
    });
    const settled = good.find((r) => r.settled);
    const state = terrainState(
      settled ? { terrain: settled.terrain, at: settled.at } : null,
      good.filter((r) => !r.settled).map((r, i) => ({ userId: String(i), terrain: r.terrain, at: r.at }))
    );
    byAdventure[id] = {
      ...state,
      mine: good.find((r) => r.mine)?.terrain ?? null,
      answers: good
        .filter((r) => r.settled || r.name)
        .map((r) => ({
          name: r.settled ? "Admin's answer" : r.name!,
          at: r.at,
          terrain: r.terrain,
          note: r.note,
        }))
        .sort((a, b) => b.at.localeCompare(a.at)),
    };
  }

  // What doing something proves: your own check of it, else what others agree on.
  const proven = ((doneRes.data ?? []) as Array<{ adventure_id: string }>).map((d) => {
    const t = byAdventure[d.adventure_id];
    if (!t) return null;
    if (t.mine) return t.mine;
    if (!t.terrain) return null;
    const agreed = { ...t.terrain };
    for (const k of t.disputed) agreed[k] = 0;
    return agreed;
  });
  return {
    byAdventure,
    done: hardest([...proven, parseTerrain((elseRes.data as { terrain: unknown } | null)?.terrain)]),
    roads: ((roadRes.data ?? []) as Array<{ adventure_id: string; steps: string[] }>).map((r) => ({
      adventureId: r.adventure_id,
      steps: r.steps,
    })),
  };
}

/** Say what the terrain was like (done it), or settle a disagreement (admin). */
export async function checkTerrain(
  adventureId: string,
  raw: unknown,
  note: string,
  settle: boolean
): Promise<Result> {
  const { supabase } = await authed();
  const terrain = parseTerrain(raw);
  if (!terrain) return { error: "Answer every row." };
  const { error } = await supabase.rpc("check_adventure_terrain", {
    p_adventure_id: adventureId,
    p_terrain: terrain,
    p_note: note.slice(0, 500),
    p_settle: settle,
  });
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}

/** "I've done this elsewhere": raises what you've done, never lowers it. */
export async function addTerrainExperience(raw: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const terrain = parseTerrain({ ...NO_TERRAIN, ...(raw as object) });
  if (!terrain) return { error: "That didn't look right." };
  const { data } = await supabase.from("terrain_experience").select("terrain").maybeSingle();
  const { error } = await supabase.from("terrain_experience").upsert({
    user_id: user.id,
    terrain: hardest([terrain, parseTerrain((data as { terrain: unknown } | null)?.terrain)]),
  });
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}

export async function startRoad(adventureId: string, steps: string[]): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("adventure_roads")
    .upsert({ user_id: user.id, adventure_id: adventureId, steps: steps.slice(0, 10) });
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}

export async function dropRoad(adventureId: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("adventure_roads")
    .delete()
    .eq("user_id", user.id)
    .eq("adventure_id", adventureId);
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}
