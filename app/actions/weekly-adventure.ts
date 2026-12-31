"use server";

// One adventure at the end of a week's review (migration 0129). The pick itself is
// made in lib/domain/weekly-pick.ts; this reads what it needs and remembers it.

import { redirect } from "next/navigation";
import { z } from "zod";

import { getAdventureCatalog } from "@/app/actions/adventures";
import { getMyCertificates, getMySteps } from "@/app/actions/kit";
import { getMyLevelResults } from "@/app/actions/levels";
import { getTerrainBundle } from "@/app/actions/terrain";
import { haversineKm, type Adventure } from "@/lib/domain/adventures";
import { holds } from "@/lib/domain/kit";
import { fitnessFrom } from "@/lib/domain/levels";
import { weeklyPick, type PickFit } from "@/lib/domain/weekly-pick";
import { readHomeCity } from "@/lib/supabase/home-city";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };
const FAILED = { error: "Couldn't save that. Try again." };

export type WeeklyAdventure =
  | { kind: "no-city" }
  | {
      kind: "pick";
      adventure: Adventure;
      km: number;
      city: string;
      /** Null = it was picked earlier, and things have changed since. */
      fit: PickFit | null;
      answer: "added" | "no" | null;
    };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** The pick for the week that starts on `week`, or null when it's off or there's nothing suitable. */
export async function getWeeklyAdventure(week: string, today: string): Promise<WeeklyAdventure | null> {
  const { supabase, user } = await authed();
  const [{ data: profile }, city, { data: past }] = await Promise.all([
    supabase.from("profiles").select("weekly_adventure").eq("id", user.id).maybeSingle(),
    readHomeCity(),
    supabase.from("adventure_picks").select("week_start, adventure_id, answer").eq("user_id", user.id),
  ]);
  if (!(profile as { weekly_adventure: boolean } | null)?.weekly_adventure) return null;
  if (!city) return { kind: "no-city" };

  const [catalog, results, steps, terrain, certificates] = await Promise.all([
    getAdventureCatalog(),
    getMyLevelResults(),
    getMySteps(),
    getTerrainBundle(),
    getMyCertificates(),
  ]);
  const picks = (past ?? []) as Array<{ week_start: string; adventure_id: string; answer: "added" | "no" | null }>;
  const already = picks.find((p) => p.week_start === week);
  const terrainOf = (id: string) => terrain.byAdventure[id]?.terrain ?? null;
  const pick = weeklyPick({
    // The one already offered this week is the only one to look at.
    adventures: already ? catalog.adventures.filter((a) => a.id === already.adventure_id).map((a) => ({ ...a, doneOn: null })) : catalog.adventures,
    terrainOf,
    met: terrain.done,
    offered: new Set(picks.filter((p) => p !== already).map((p) => p.adventure_id)),
    held: (c) => holds(c, certificates, today) === "yes",
    city,
    fitness: fitnessFrom(results, today, steps),
    day: today,
    week,
    seed: user.id,
  });
  const id = already?.adventure_id ?? pick?.id;
  const adventure = catalog.adventures.find((a) => a.id === id && a.status === "approved");
  return adventure
    ? {
        kind: "pick",
        adventure,
        km: haversineKm(city, adventure),
        city: city.name,
        fit: pick?.fit ?? null,
        answer: already?.answer ?? null,
      }
    : null;
}

const pickSchema = z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), adventureId: z.uuid() });

/** It's been shown, so it won't come up in another week. */
export async function offeredAdventure(week: string, adventureId: string): Promise<Result> {
  const parsed = pickSchema.safeParse({ week, adventureId });
  if (!parsed.success) return FAILED;
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("adventure_picks")
    .upsert(
      { user_id: user.id, week_start: parsed.data.week, adventure_id: parsed.data.adventureId },
      { onConflict: "user_id,week_start", ignoreDuplicates: true }
    );
  return error ? FAILED : { ok: true };
}

/** "Not this one". Adding it is noted when the activity is made (createActivity). */
export async function declineAdventure(week: string, adventureId: string): Promise<Result> {
  const parsed = pickSchema.safeParse({ week, adventureId });
  if (!parsed.success) return FAILED;
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("adventure_picks")
    .upsert(
      { user_id: user.id, week_start: parsed.data.week, adventure_id: parsed.data.adventureId, answer: "no" },
      { onConflict: "user_id,week_start" }
    );
  return error ? FAILED : { ok: true };
}

export async function getWeeklyAdventureOn(): Promise<boolean> {
  const { supabase, user } = await authed();
  const { data } = await supabase.from("profiles").select("weekly_adventure").eq("id", user.id).maybeSingle();
  return (data as { weekly_adventure: boolean } | null)?.weekly_adventure ?? true;
}

export async function setWeeklyAdventure(on: boolean): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("profiles").update({ weekly_adventure: on === true }).eq("id", user.id);
  return error ? FAILED : { ok: true };
}
