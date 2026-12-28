"use server";

// ---------------------------------------------------------------------------
// Results behind every skill's level (migrations 0106 + 0121). Levels themselves
// are computed from these in lib/domain/levels.ts, never stored.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { CARDIO_LIMITS, CARDIO_TYPES, hasClimb } from "@/lib/domain/cardio";
import { canFavorite } from "@/lib/domain/coach-specialties";
import {
  GRADES,
  MIN_RUN_M,
  impossible,
  isSkillKey,
  levelsFrom,
  type LevelResult,
  type MyLevels,
  type SkillKey,
} from "@/lib/domain/levels";
import { MIN_SKI_M, MIN_SWIM_M } from "@/lib/domain/sports";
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
  kind: z.enum([...CARDIO_TYPES, "climb"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  distanceM: z.number().min(0).max(CARDIO_LIMITS.distanceM),
  grade: z.enum(GRADES).nullable().default(null),
  timeSec: amount(CARDIO_LIMITS.timeSec),
  climbM: amount(CARDIO_LIMITS.climbM),
  packKg: amount(CARDIO_LIMITS.packKg),
  source: z.enum(["manual", "workout", "adventure"]),
  estimated: z.boolean(),
  label: z.string().nullable(),
  adventureId: z.string().nullable(),
});

/** Everything the caller has logged that counts toward a level, wherever it was logged. */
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

/** Starred skills, abilities, strength areas and exercises, oldest star first (migration 0109). */
export async function getFavoriteSkills(): Promise<string[]> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("profiles")
    .select("favorite_skills")
    .eq("id", user.id)
    .maybeSingle();
  if (error) console.error("favorite_skills failed:", error.message);
  const raw: unknown = data?.favorite_skills;
  return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === "string" && canFavorite(k)) : [];
}

export async function setSkillFavorite(key: string, on: boolean): Promise<Result> {
  if (!canFavorite(key)) return { error: "That skill doesn't exist." };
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

export type StaleLevel = { skill: SkillKey; lastOn: string };

/** Levels with no new result for longer than you chose (migration 0110). */
export async function getStaleLevels(): Promise<StaleLevel[]> {
  const { supabase } = await authed();
  const { data, error } = await supabase.rpc("get_my_stale_levels");
  if (error) console.error("get_my_stale_levels failed:", error.message);
  return ((data ?? []) as Array<{ skill: string; last_on: string }>).flatMap((r) =>
    isSkillKey(r.skill) ? [{ skill: r.skill, lastOn: r.last_on }] : []
  );
}

/** Quiet until there's a newer result that goes stale. */
export async function dismissStaleLevel(skill: string, lastOn: string): Promise<Result> {
  if (!isSkillKey(skill) || !/^\d{4}-\d{2}-\d{2}$/.test(lastOn)) return { error: "Unknown level." };
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("level_nudge_seen")
    .upsert({ user_id: user.id, skill, last_on: lastOn }, { onConflict: "user_id,skill" });
  return error ? { error: "Couldn't save that. Try again." } : { ok: true };
}

/** Days before a level counts as stale; null = never remind. */
export async function getLevelNudgeDays(): Promise<number | null> {
  const { supabase, user } = await authed();
  const { data } = await supabase.from("profiles").select("level_nudge_days").eq("id", user.id).maybeSingle();
  return (data?.level_nudge_days as number | null | undefined) ?? null;
}

export async function setLevelNudgeDays(days: number | null): Promise<Result> {
  if (days !== null && ![30, 60, 90, 180].includes(days)) return { error: "Unknown choice." };
  const { supabase, user } = await authed();
  const { error } = await supabase.from("profiles").update({ level_nudge_days: days }).eq("id", user.id);
  return error ? { error: "Couldn't save that. Try again." } : { ok: true };
}

const climbSchema = z.object({
  kind: z.literal("climb"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  grade: z.enum(GRADES),
  /** Gym grades vary, so a gym climb is an estimate. */
  gym: z.boolean(),
});

const inputSchema = z.object({
  kind: z.enum(CARDIO_TYPES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  distanceM: z.number().positive().max(CARDIO_LIMITS.distanceM),
  timeSec: z.number().int().positive().max(CARDIO_LIMITS.timeSec).nullable(),
  climbM: z.number().min(0).max(CARDIO_LIMITS.climbM).nullable(),
  packKg: z.number().min(0).max(CARDIO_LIMITS.packKg).nullable(),
  estimated: z.boolean(),
});

const inFuture = (date: string) => date > new Date(Date.now() + 86400000).toISOString().slice(0, 10);

export async function logClimb(raw: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const p = climbSchema.safeParse(raw);
  if (!p.success) return { error: "Pick a grade and a date." };
  if (inFuture(p.data.date)) return { error: "That date is in the future." };
  const { error } = await supabase.from("level_results").insert({
    user_id: user.id,
    kind: "climb",
    occurred_on: p.data.date,
    grade: p.data.grade,
    estimated: p.data.gym,
  });
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}

/** The shortest that counts, where the level is a pace. */
const SHORTEST = { run: [MIN_RUN_M, "Runs count from 60 m."], swim: [MIN_SWIM_M, "Swims count from 100 m or 100 yards."], ski: [MIN_SKI_M, "Skis count from 5 km (3.1 mi)."] } as const;

export async function logLevelResult(raw: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const p = inputSchema.safeParse(raw);
  if (!p.success) return { error: "Add a distance and a date." };
  const r = p.data;
  if (inFuture(r.date)) return { error: "That date is in the future." };
  if (r.kind === "run" || r.kind === "swim" || r.kind === "ski") {
    if (!r.timeSec) return { error: "Add your time." };
    if (r.distanceM < SHORTEST[r.kind][0]) return { error: SHORTEST[r.kind][1] };
  }
  if (r.timeSec && impossible(r.kind, r.distanceM, r.timeSec))
    return { error: "That's faster than the world record. Check the distance and time." };

  // Only one rough starting answer at a time.
  if (r.estimated) {
    const { error } = await supabase
      .from("level_results")
      .delete()
      .eq("user_id", user.id)
      .eq("kind", r.kind)
      .eq("estimated", true);
    if (error) return { error: "Couldn't save that. Try again." };
  }
  const { error } = await supabase.from("level_results").insert({
    user_id: user.id,
    kind: r.kind,
    occurred_on: r.date,
    distance_m: r.distanceM,
    time_sec: r.timeSec,
    climb_m: hasClimb(r.kind) ? r.climbM : null,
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
