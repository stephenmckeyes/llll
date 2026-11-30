"use server";

// ---------------------------------------------------------------------------
// Adventures (migration 0096) — catalog reads, submit / edit / delete, admin
// review, "I've done this", and reviews. RLS does the gating:
//   - everyone sees approved adventures; submitters see their own pending /
//     rejected ones; admins see everything;
//   - submitters edit/delete only while pending or rejected (an edit resubmits
//     — the adventures_guard trigger forces status back to 'pending');
//   - completions are your own; reviews need a completion.
// "Add to my calendar" goes through the normal createActivity form with a
// hidden adventureId (see NewActivityModal), so a calendar copy is a regular
// activity that marks the adventure done when completed (DB trigger).
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  parseAdventureInput,
  type Adventure,
  type AdventureCategory,
  type AdventurePrereq,
  type AdventureSkill,
  type AdventureStatus,
} from "@/lib/domain/adventures";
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

const ADV_COLS =
  "id, created_by, name, description, category, location_label, lat, lng, skill_level, skill_notes, equipment, distance_km, elevation_gain_m, est_duration_minutes, min_people, other_info, status, review_note, created_at";

type AdvRow = {
  id: string;
  created_by: string | null;
  name: string;
  description: string | null;
  category: AdventureCategory;
  location_label: string;
  lat: number;
  lng: number;
  skill_level: AdventureSkill;
  skill_notes: string | null;
  equipment: string[] | null;
  distance_km: number | string | null;
  elevation_gain_m: number | null;
  est_duration_minutes: number | null;
  min_people: number;
  other_info: string | null;
  status: AdventureStatus;
  review_note: string | null;
  created_at: string;
};

function toAdventure(
  r: AdvRow,
  prereqs: AdventurePrereq[],
  doneOn: string | null,
  stats: { avg: number | null; reviews: number; done: number } | undefined
): Adventure {
  return {
    id: r.id,
    createdBy: r.created_by,
    name: r.name,
    description: r.description,
    category: r.category,
    locationLabel: r.location_label,
    lat: r.lat,
    lng: r.lng,
    skillLevel: r.skill_level,
    skillNotes: r.skill_notes,
    equipment: r.equipment ?? [],
    distanceKm: r.distance_km === null ? null : Number(r.distance_km),
    elevationGainM: r.elevation_gain_m,
    estDurationMinutes: r.est_duration_minutes,
    minPeople: r.min_people,
    otherInfo: r.other_info,
    status: r.status,
    reviewNote: r.review_note,
    createdAt: r.created_at,
    prerequisites: prereqs,
    doneOn,
    avgRating: stats?.avg ?? null,
    reviewCount: stats?.reviews ?? 0,
    doneCount: stats?.done ?? 0,
  };
}

export type AdventureCatalog = {
  adventures: Adventure[];
  isAdmin: boolean;
  userId: string;
};

/** Every adventure the viewer can see, with prerequisites, their completion
 *  and the public rating / done counts. */
export async function getAdventureCatalog(): Promise<AdventureCatalog> {
  const { supabase, user } = await authed();
  const [advRes, preRes, doneRes, statsRes, profRes] = await Promise.all([
    supabase.from("adventures").select(ADV_COLS).order("name"),
    supabase.from("adventure_prerequisites").select("adventure_id, requires_id, kind"),
    supabase.from("adventure_completions").select("adventure_id, completed_on"),
    supabase.rpc("get_adventure_stats"),
    supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
  ]);
  const rows = (advRes.data ?? []) as AdvRow[];
  const nameById = new Map(rows.map((r) => [r.id, r.name]));
  const prereqsBy = new Map<string, AdventurePrereq[]>();
  for (const p of (preRes.data ?? []) as Array<{
    adventure_id: string;
    requires_id: string;
    kind: "required" | "recommended";
  }>) {
    const name = nameById.get(p.requires_id);
    if (!name) continue; // not visible to this viewer
    const list = prereqsBy.get(p.adventure_id) ?? [];
    list.push({ id: p.requires_id, name, kind: p.kind });
    prereqsBy.set(p.adventure_id, list);
  }
  const doneBy = new Map(
    ((doneRes.data ?? []) as Array<{ adventure_id: string; completed_on: string }>).map((d) => [
      d.adventure_id,
      d.completed_on,
    ])
  );
  const statsBy = new Map(
    (
      (statsRes.data ?? []) as Array<{
        adventure_id: string;
        avg_rating: number | string | null;
        review_count: number;
        done_count: number;
      }>
    ).map((s) => [
      s.adventure_id,
      {
        avg: s.avg_rating === null ? null : Number(s.avg_rating),
        reviews: s.review_count,
        done: s.done_count,
      },
    ])
  );
  return {
    adventures: rows.map((r) =>
      toAdventure(r, prereqsBy.get(r.id) ?? [], doneBy.get(r.id) ?? null, statsBy.get(r.id))
    ),
    isAdmin: Boolean((profRes.data as { is_admin?: boolean } | null)?.is_admin),
    userId: user.id,
  };
}

export type AdventureReview = {
  userId: string;
  name: string;
  rating: number;
  body: string | null;
  updatedAt: string;
};

export async function getAdventureReviews(adventureId: string): Promise<AdventureReview[]> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_adventure_reviews", { p_adventure_id: adventureId });
  return (
    (data ?? []) as Array<{
      user_id: string;
      username: string | null;
      display_name: string | null;
      rating: number;
      body: string | null;
      updated_at: string;
    }>
  ).map((r) => ({
    userId: r.user_id,
    name: r.display_name || (r.username ? `@${r.username}` : "Someone"),
    rating: r.rating,
    body: r.body,
    updatedAt: r.updated_at,
  }));
}

async function writePrereqs(
  supabase: Awaited<ReturnType<typeof createClient>>,
  adventureId: string,
  prereqs: Array<{ id: string; kind: "required" | "recommended" }>
): Promise<string | null> {
  await supabase.from("adventure_prerequisites").delete().eq("adventure_id", adventureId);
  const rows = prereqs
    .filter((p) => p.id !== adventureId)
    .map((p) => ({ adventure_id: adventureId, requires_id: p.id, kind: p.kind }));
  if (rows.length === 0) return null;
  const { error } = await supabase.from("adventure_prerequisites").insert(rows);
  return error ? error.message : null;
}

function toRow(v: ReturnType<typeof parseAdventureInput> & { ok: true }) {
  const a = v.value;
  return {
    name: a.name,
    description: a.description,
    category: a.category,
    location_label: a.locationLabel,
    lat: a.lat,
    lng: a.lng,
    skill_level: a.skillLevel,
    skill_notes: a.skillNotes,
    equipment: a.equipment,
    distance_km: a.distanceKm,
    elevation_gain_m: a.elevationGainM,
    est_duration_minutes: a.estDurationMinutes,
    min_people: a.minPeople,
    other_info: a.otherInfo,
  };
}

/** Submit a new adventure. Non-admins' go in as 'pending' (DB-enforced);
 *  an admin's are approved straight away. */
export async function submitAdventure(
  raw: unknown
): Promise<{ ok: true; id: string; status: AdventureStatus } | { error: string }> {
  const { supabase, user } = await authed();
  const parsed = parseAdventureInput(raw);
  if (!parsed.ok) return { error: parsed.error };
  const { data: prof } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  const isAdmin = Boolean((prof as { is_admin?: boolean } | null)?.is_admin);
  const { data, error } = await supabase
    .from("adventures")
    .insert({
      ...toRow(parsed),
      created_by: user.id,
      ...(isAdmin
        ? { status: "approved", reviewed_by: user.id, reviewed_at: new Date().toISOString() }
        : {}),
    })
    .select("id, status")
    .single();
  if (error || !data) return { error: error?.message ?? "Couldn't submit it." };
  const row = data as { id: string; status: AdventureStatus };
  const perr = await writePrereqs(supabase, row.id, parsed.value.prerequisites);
  if (perr) return { error: `Saved, but prerequisites failed: ${perr}` };
  revalidatePath("/adventures");
  return { ok: true, id: row.id, status: row.status };
}

/** Edit an adventure (submitter: while pending/rejected — resubmits; admin:
 *  any, status unchanged). */
export async function updateAdventure(id: string, raw: unknown): Promise<Result> {
  const { supabase } = await authed();
  const parsed = parseAdventureInput(raw);
  if (!parsed.ok) return { error: parsed.error };
  const { data, error } = await supabase
    .from("adventures")
    .update(toRow(parsed))
    .eq("id", id)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "You can't edit this adventure." };
  const perr = await writePrereqs(supabase, id, parsed.value.prerequisites);
  if (perr) return { error: `Saved, but prerequisites failed: ${perr}` };
  revalidatePath("/adventures");
  return { ok: true };
}

export async function deleteAdventure(id: string): Promise<Result> {
  const { supabase } = await authed();
  const { data, error } = await supabase.from("adventures").delete().eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "You can't delete this adventure." };
  revalidatePath("/adventures");
  return { ok: true };
}

/** Admin: approve / reject (with an optional note to the submitter). */
export async function reviewAdventureSubmission(
  id: string,
  status: "approved" | "rejected",
  note?: string
): Promise<Result> {
  const { supabase } = await authed();
  const { error } = await supabase.rpc("set_adventure_status", {
    p_adventure_id: id,
    p_status: status,
    p_note: note ?? null,
  });
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  revalidatePath("/notifications");
  return { ok: true };
}

/** Admin: how many submissions are waiting (0 for everyone else — RLS only
 *  shows non-admins their own, which aren't counted). */
export async function getPendingAdventureCount(): Promise<number> {
  const { supabase, user } = await authed();
  const { count } = await supabase
    .from("adventures")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .neq("created_by", user.id);
  return count ?? 0;
}

/** "I've done this" (or un-mark). */
export async function setAdventureDone(
  adventureId: string,
  done: boolean,
  completedOn?: string
): Promise<Result> {
  const { supabase, user } = await authed();
  if (!done) {
    const { error } = await supabase
      .from("adventure_completions")
      .delete()
      .eq("adventure_id", adventureId)
      .eq("user_id", user.id);
    if (error) return { error: error.message };
  } else {
    const day =
      completedOn && /^\d{4}-\d{2}-\d{2}$/.test(completedOn)
        ? completedOn
        : new Date().toISOString().slice(0, 10);
    const { error } = await supabase
      .from("adventure_completions")
      .upsert(
        { user_id: user.id, adventure_id: adventureId, completed_on: day, source: "manual" },
        { onConflict: "user_id,adventure_id" }
      );
    if (error) return { error: error.message };
  }
  revalidatePath("/adventures");
  return { ok: true };
}

export async function submitAdventureReview(
  adventureId: string,
  rating: number,
  body: string
): Promise<Result> {
  const { supabase, user } = await authed();
  const r = Math.round(Number(rating));
  if (!(r >= 1 && r <= 5)) return { error: "Pick 1–5 stars." };
  const text = String(body ?? "").trim().slice(0, 2000);
  const { error } = await supabase.from("adventure_reviews").upsert(
    {
      adventure_id: adventureId,
      user_id: user.id,
      rating: r,
      body: text || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "adventure_id,user_id" }
  );
  if (error) {
    return {
      error: error.message.includes("row-level security")
        ? "Mark it done first — reviews are from people who've done it."
        : error.message,
    };
  }
  revalidatePath("/adventures");
  return { ok: true };
}

export async function deleteMyAdventureReview(adventureId: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("adventure_reviews")
    .delete()
    .eq("adventure_id", adventureId)
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}
