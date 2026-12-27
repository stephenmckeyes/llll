"use server";

// ---------------------------------------------------------------------------
// Results behind running and hiking levels (migration 0106). Levels themselves
// are computed from these in lib/domain/levels.ts, never stored.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { CARDIO_LIMITS } from "@/lib/domain/cardio";
import {
  MIN_RUN_M,
  fasterThanRecord,
  isSkillKey,
  levelsFrom,
  type LevelResult,
  type MyLevels,
  type SkillKey,
} from "@/lib/domain/levels";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const amount = (max: number) =>
  z.number().positive().max(max).nullable().catch(null).default(null);

const resultSchema = z.object({
  id: z.string(),
  kind: z.enum(["run", "hike"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  distanceM: z.number().positive().max(CARDIO_LIMITS.distanceM),
  timeSec: amount(CARDIO_LIMITS.timeSec),
  climbM: amount(CARDIO_LIMITS.climbM),
  packKg: amount(CARDIO_LIMITS.packKg),
  source: z.enum(["manual", "workout", "adventure"]),
  estimated: z.boolean(),
  label: z.string().nullable(),
  adventureId: z.string().nullable(),
});

/** Every run and hike the caller has logged, wherever it was logged. */
export async function getMyLevelResults(): Promise<LevelResult[]> {
  const { supabase } = await authed();
  const { data, error } = await supabase.rpc("get_my_level_results");
  if (error) {
    console.error("get_my_level_results failed:", error.message);
    return [];
  }
  const all: LevelResult[] = [];
  for (const raw of Array.isArray(data) ? data : []) {
    const r = resultSchema.safeParse(raw);
    if (r.success) all.push(r.data);
  }
  // An adventure logged through its calendar copy is the same outing twice;
  // keep the logged one, which has the real numbers.
  const key = (r: LevelResult) => `${r.adventureId}|${r.date}`;
  const logged = new Set(all.filter((r) => r.source === "workout").map(key));
  return all.filter((r) => r.source !== "adventure" || !logged.has(key(r)));
}

export async function getMyLevels(): Promise<MyLevels> {
  return levelsFrom(await getMyLevelResults(), new Date().toISOString().slice(0, 10));
}

/** Starred skills, oldest star first (migration 0109). */
export async function getFavoriteSkills(): Promise<SkillKey[]> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("profiles")
    .select("favorite_skills")
    .eq("id", user.id)
    .maybeSingle();
  if (error) console.error("favorite_skills failed:", error.message);
  const raw: unknown = data?.favorite_skills;
  return Array.isArray(raw) ? raw.filter(isSkillKey) : [];
}

export async function setSkillFavorite(key: string, on: boolean): Promise<Result> {
  if (!isSkillKey(key)) return { error: "That skill doesn't exist." };
  const { supabase, user } = await authed();
  const { data, error: readError } = await supabase
    .from("profiles")
    .select("favorite_skills")
    .eq("id", user.id)
    .single();
  if (readError) return { error: "Couldn't save that. Try again." };
  const rest = ((data.favorite_skills ?? []) as string[]).filter((k) => k !== key);
  const { error } = await supabase
    .from("profiles")
    .update({ favorite_skills: on ? [...rest, key] : rest })
    .eq("id", user.id);
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}

const inputSchema = z.object({
  kind: z.enum(["run", "hike"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  distanceM: z.number().positive().max(CARDIO_LIMITS.distanceM),
  timeSec: z.number().int().positive().max(CARDIO_LIMITS.timeSec).nullable(),
  climbM: z.number().min(0).max(CARDIO_LIMITS.climbM).nullable(),
  packKg: z.number().min(0).max(CARDIO_LIMITS.packKg).nullable(),
  estimated: z.boolean(),
});

export async function logLevelResult(raw: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const p = inputSchema.safeParse(raw);
  if (!p.success) return { error: "Add a distance and a date." };
  const r = p.data;
  if (r.date > new Date(Date.now() + 86400000).toISOString().slice(0, 10))
    return { error: "That date is in the future." };
  if (r.kind === "run" && !r.timeSec) return { error: "Add your time." };
  if (r.kind === "run" && r.distanceM < MIN_RUN_M)
    return { error: `Runs count from ${MIN_RUN_M} m.` };
  if (r.timeSec && fasterThanRecord(r.distanceM, r.timeSec))
    return { error: "That's faster than the world record. Check the distance and time." };

  // Only one rough starting answer at a time.
  if (r.estimated) {
    const { error } = await supabase
      .from("level_results")
      .delete()
      .eq("user_id", user.id)
      .eq("estimated", true);
    if (error) return { error: "Couldn't save that. Try again." };
  }
  const { error } = await supabase.from("level_results").insert({
    user_id: user.id,
    kind: r.kind,
    occurred_on: r.date,
    distance_m: r.distanceM,
    time_sec: r.timeSec,
    climb_m: r.climbM,
    pack_kg: r.kind === "hike" ? r.packKg : null,
    estimated: r.estimated,
  });
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}

export async function deleteLevelResult(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("level_results")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: "Couldn't remove that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}
