"use server";

// ---------------------------------------------------------------------------
// Adventures (migration 0096) — catalog reads, submit / edit / delete, admin
// review, and outings (each time you did one, with its review). RLS does the gating:
//   - everyone sees approved adventures; submitters see their own pending /
//     rejected ones; admins see everything;
//   - submitters edit/delete only while pending or rejected (an edit resubmits
//     — the adventures_guard trigger forces status back to 'pending');
//   - outings are your own; only their reviews are public (0108).
// "Add to my calendar" goes through the normal createActivity form with a
// hidden adventureId (see NewActivityModal), so a calendar copy is a regular
// activity that marks the adventure done when completed (DB trigger).
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  cleanHazards,
  PROBLEM_REASONS,
  adventureToInput,
  diffAdventureInput,
  parseAdventureInput,
  type Adventure,
  type AdventureCategory,
  type AdventureInput,
  type AdventurePrereq,
  type AdventureSkill,
  type AdventureStatus,
  type Hazard,
  type HazardReport,
  type Outing,
  type ProblemReason,
} from "@/lib/domain/adventures";
import { CARDIO_LIMITS } from "@/lib/domain/cardio";
import { cleanCertificates, cleanNeeds } from "@/lib/domain/kit";
import { cleanRaces } from "@/lib/domain/races";
import { allRows } from "@/lib/supabase/all-rows";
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
  "id, created_by, name, description, category, location_label, lat, lng, skill_level, skill_notes, equipment, gear, certificates, distance_km, elevation_gain_m, est_duration_minutes, climb_grade, skill_min, skill_max, min_people, other_info, event_url, event_on, races, status, review_note, created_at";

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
  gear: string[] | null;
  certificates: string[] | null;
  distance_km: number | string | null;
  elevation_gain_m: number | null;
  est_duration_minutes: number | null;
  climb_grade: string | null;
  skill_min: number | null;
  skill_max: number | null;
  min_people: number;
  other_info: string | null;
  event_url: string | null;
  event_on: string | null;
  races: string[];
  status: AdventureStatus;
  review_note: string | null;
  created_at: string;
};

function toAdventure(
  r: AdvRow,
  prereqs: AdventurePrereq[],
  outings: Outing[],
  stats: { avg: number | null; reviews: number; done: number } | undefined,
  hazardReports: HazardReport[] = []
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
    gear: r.gear && cleanNeeds(r.gear),
    certificates: cleanCertificates(r.certificates),
    distanceKm: r.distance_km === null ? null : Number(r.distance_km),
    elevationGainM: r.elevation_gain_m,
    estDurationMinutes: r.est_duration_minutes,
    climbGrade: r.climb_grade,
    skillMin: r.skill_min,
    skillMax: r.skill_max,
    minPeople: r.min_people,
    otherInfo: r.other_info,
    eventUrl: r.event_url,
    eventOn: r.event_on,
    races: cleanRaces(r.races),
    status: r.status,
    reviewNote: r.review_note,
    createdAt: r.created_at,
    prerequisites: prereqs,
    outings,
    doneOn: outings[0]?.on ?? null,
    avgRating: stats?.avg ?? null,
    reviewCount: stats?.reviews ?? 0,
    doneCount: stats?.done ?? 0,
    hazardReports,
  };
}

export type AdventureCatalog = {
  adventures: Adventure[];
  isAdmin: boolean;
  userId: string;
  /** Admin only: suggested edits + reported problems waiting (else []). */
  feedback: AdventureFeedback[];
};

export type AdventureFeedback = {
  id: string;
  adventureId: string;
  from: string;
  kind: "edit" | "problem";
  reason: ProblemReason | null;
  note: string | null;
  changes: Partial<AdventureInput> | null;
  createdAt: string;
};

/** Every adventure the viewer can see, with prerequisites, their completion
 *  and the public rating / done counts. */
export async function getAdventureCatalog(): Promise<AdventureCatalog> {
  const { supabase, user } = await authed();
  const [advRes, preRes, doneRes, statsRes, profRes, condRes, fbRes] = await Promise.all([
    allRows((from, to) => supabase.from("adventures").select(ADV_COLS).order("name").order("id").range(from, to)),
    supabase.from("adventure_prerequisites").select("adventure_id, requires_id, kind"),
    supabase
      .from("adventure_completions")
      .select("id, adventure_id, completed_on, time_sec, rating, review, did_as")
      .order("completed_on", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.rpc("get_adventure_stats"),
    supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
    supabase.rpc("get_recent_adventure_hazards"),
    supabase.rpc("get_open_adventure_feedback"), // [] for non-admins
  ]);
  const condBy = new Map<string, HazardReport[]>();
  for (const c of (condRes.data ?? []) as Array<{ adventure_id: string; observed_on: string; hazards: unknown }>)
    condBy.set(c.adventure_id, [
      ...(condBy.get(c.adventure_id) ?? []),
      { on: c.observed_on, hazards: cleanHazards(c.hazards) },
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
  const outingsBy = new Map<string, Outing[]>();
  for (const d of (doneRes.data ?? []) as Array<{
    id: string;
    adventure_id: string;
    completed_on: string;
    time_sec: number | null;
    rating: number | null;
    review: string | null;
    did_as: string | null;
  }>) {
    const list = outingsBy.get(d.adventure_id) ?? [];
    list.push({
      id: d.id,
      on: d.completed_on,
      timeSec: d.time_sec,
      rating: d.rating,
      review: d.review,
      ran: d.did_as === "run",
    });
    outingsBy.set(d.adventure_id, list);
  }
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
      toAdventure(
        r,
        prereqsBy.get(r.id) ?? [],
        outingsBy.get(r.id) ?? [],
        statsBy.get(r.id),
        condBy.get(r.id)
      )
    ),
    isAdmin: Boolean((profRes.data as { is_admin?: boolean } | null)?.is_admin),
    userId: user.id,
    feedback: (
      (fbRes.data ?? []) as Array<{
        id: string;
        adventure_id: string;
        username: string | null;
        display_name: string | null;
        kind: "edit" | "problem";
        reason: ProblemReason | null;
        note: string | null;
        changes: Partial<AdventureInput> | null;
        created_at: string;
      }>
    ).map((f) => ({
      id: f.id,
      adventureId: f.adventure_id,
      from: f.display_name || (f.username ? `@${f.username}` : "Someone"),
      kind: f.kind,
      reason: f.reason,
      note: f.note,
      changes: f.changes,
      createdAt: f.created_at,
    })),
  };
}

export type AdventureReview = {
  id: string;
  userId: string;
  name: string;
  rating: number;
  body: string | null;
  /** The day they did it. */
  on: string;
};

export async function getAdventureReviews(adventureId: string): Promise<AdventureReview[]> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_adventure_reviews", { p_adventure_id: adventureId });
  return (
    (data ?? []) as Array<{
      id: string;
      user_id: string;
      username: string | null;
      display_name: string | null;
      rating: number;
      body: string | null;
      completed_on: string;
    }>
  ).map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.display_name || (r.username ? `@${r.username}` : "Someone"),
    rating: r.rating,
    body: r.body,
    on: r.completed_on,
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

function toRow(a: AdventureInput) {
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
    gear: a.gear,
    certificates: a.certificates,
    distance_km: a.distanceKm,
    elevation_gain_m: a.elevationGainM,
    est_duration_minutes: a.estDurationMinutes,
    climb_grade: a.category === "climb" ? a.climbGrade : null,
    skill_min: a.skillMin,
    skill_max: a.skillMax,
    min_people: a.minPeople,
    other_info: a.otherInfo,
    event_url: a.eventUrl,
    event_on: a.eventOn,
    races: a.races,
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
      ...toRow(parsed.value),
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
    .update(toRow(parsed.value))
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

/** Admin: how many submissions, suggested edits and reports are waiting (0 for everyone else — RLS only
 *  shows non-admins their own, which aren't counted). */
export async function getPendingAdventureCount(): Promise<number> {
  const { supabase, user } = await authed();
  const { count } = await supabase
    .from("adventures")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    // Drafts added in bulk have no submitter; plain neq() would skip them.
    .or(`created_by.is.null,created_by.neq.${user.id}`);
  // Suggested edits / reported problems — the RPC is empty for non-admins.
  const { data: feedback } = await supabase.rpc("get_open_adventure_feedback");
  return (count ?? 0) + ((feedback as unknown[] | null)?.length ?? 0);
}

export type OutingInput = {
  on: string;
  timeSec: number | null;
  rating: number | null;
  review: string;
  /** They ran it: a hiking trail then counts as a run. */
  ran: boolean;
  condition: { hazards: string[]; body: string } | null;
  /** Editing: the condition report this replaces (its day or answer changed). */
  dropConditionId?: string | null;
};

/** Log one time you did an adventure, or edit one (outingId). The same popup
 *  can report the day's conditions. */
export async function saveOuting(
  adventureId: string,
  outingId: string | null,
  input: OutingInput
): Promise<Result> {
  const { supabase, user } = await authed();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.on)) return { error: "Pick the day you did it." };
  // A day of slack: "today" depends on where they are.
  if (input.on > new Date(Date.now() + 86400000).toISOString().slice(0, 10))
    return { error: "That date is in the future." };
  const review = String(input.review ?? "").trim().slice(0, 2000) || null;
  const rating = input.rating === null ? null : Math.round(Number(input.rating));
  if (rating !== null && !(rating >= 1 && rating <= 5)) return { error: "Pick 1–5 stars." };
  if (review && rating === null) return { error: "Add a star rating to post your review." };
  const t = input.timeSec;
  const row = {
    completed_on: input.on,
    time_sec: typeof t === "number" && t > 0 && t <= CARDIO_LIMITS.timeSec ? Math.round(t) : null,
    rating,
    review,
    did_as: input.ran === true ? "run" : null,
    updated_at: new Date().toISOString(),
  };

  // Conditions first: they replace that day's report, so trying again is safe.
  if (input.condition) {
    const r = await reportAdventureCondition(adventureId, {
      hazards: input.condition.hazards,
      observedOn: input.on,
      body: input.condition.body,
    });
    if ("error" in r) return r;
  }
  if (input.dropConditionId) {
    const r = await deleteAdventureCondition(input.dropConditionId);
    if ("error" in r) return r;
  }

  if (outingId) {
    const { data, error } = await supabase
      .from("adventure_completions")
      .update(row)
      .eq("id", outingId)
      .eq("user_id", user.id)
      .select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "That outing isn't there anymore." };
  } else {
    const { error } = await supabase
      .from("adventure_completions")
      .insert({ ...row, user_id: user.id, adventure_id: adventureId, source: "manual" });
    if (error) return { error: error.message };
  }
  revalidatePath("/adventures");
  return { ok: true };
}

/** Remove one outing, with its rating and review. */
export async function deleteOuting(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("adventure_completions")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}

// --- conditions (migration 0098) ----------------------------------------------

export type AdventureCondition = {
  id: string;
  userId: string;
  name: string;
  observedOn: string;
  /** Empty = no hazards seen. */
  hazards: Hazard[];
  body: string | null;
};

export async function getAdventureConditions(adventureId: string): Promise<AdventureCondition[]> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_adventure_conditions", { p_adventure_id: adventureId });
  return (
    (data ?? []) as Array<{
      id: string;
      user_id: string;
      username: string | null;
      display_name: string | null;
      observed_on: string;
      hazards: unknown;
      body: string | null;
    }>
  ).map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.display_name || (r.username ? `@${r.username}` : "Someone"),
    observedOn: r.observed_on,
    hazards: cleanHazards(r.hazards),
    body: r.body,
  }));
}

/** Report what it was like on a day. Same day again = replaces your report. */
export async function reportAdventureCondition(
  adventureId: string,
  input: { hazards: string[]; observedOn: string; body: string }
): Promise<Result> {
  const { supabase, user } = await authed();
  const hazards = cleanHazards(input.hazards);
  const body = String(input.body ?? "").trim().slice(0, 1000) || null;
  // An answer we don't know must not turn into "no hazards seen".
  if (!Array.isArray(input.hazards) || hazards.length !== new Set(input.hazards).size)
    return { error: "Pick what was there." };
  if (hazards.includes("other") && !body) return { error: "Say what the other hazard was." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.observedOn)) return { error: "Pick the day you were there." };
  const { error } = await supabase.from("adventure_conditions").upsert(
    {
      adventure_id: adventureId,
      user_id: user.id,
      observed_on: input.observedOn,
      hazards,
      body,
    },
    { onConflict: "adventure_id,user_id,observed_on" }
  );
  if (error) {
    return {
      error: error.message.includes("row-level security")
        ? "The day can't be in the future."
        : error.message,
    };
  }
  revalidatePath("/adventures");
  return { ok: true };
}

export async function deleteAdventureCondition(id: string): Promise<Result> {
  const { supabase } = await authed();
  const { error } = await supabase.from("adventure_conditions").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  return { ok: true };
}

// --- suggested edits + reported problems (migration 0098) ----------------------

export type MyAdventureFeedback = {
  id: string;
  kind: "edit" | "problem";
  status: "open" | "accepted" | "dismissed";
};

/** Your latest suggestion / report on this adventure, one per kind. */
export async function getMyAdventureFeedback(adventureId: string): Promise<MyAdventureFeedback[]> {
  const { supabase, user } = await authed();
  const { data } = await supabase
    .from("adventure_feedback")
    .select("id, kind, status")
    .eq("adventure_id", adventureId)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  const seen = new Set<string>();
  return ((data ?? []) as MyAdventureFeedback[]).filter((f) => {
    if (seen.has(f.kind)) return false;
    seen.add(f.kind);
    return true;
  });
}

async function loadInput(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string
): Promise<AdventureInput | null> {
  const [{ data: row }, { data: pre }] = await Promise.all([
    supabase.from("adventures").select(ADV_COLS).eq("id", id).maybeSingle(),
    supabase.from("adventure_prerequisites").select("requires_id, kind").eq("adventure_id", id),
  ]);
  if (!row) return null;
  const prereqs = ((pre ?? []) as Array<{ requires_id: string; kind: "required" | "recommended" }>).map(
    (p) => ({ id: p.requires_id, name: "", kind: p.kind })
  );
  return adventureToInput(toAdventure(row as AdvRow, prereqs, [], undefined));
}

const feedbackError = (e: { code?: string; message: string }) =>
  e.code === "23505" ? "You already sent one that's still waiting." : e.message;

/** Suggest changes to an approved adventure; only what differs is stored. */
export async function suggestAdventureEdit(adventureId: string, raw: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const parsed = parseAdventureInput(raw);
  if (!parsed.ok) return { error: parsed.error };
  const current = await loadInput(supabase, adventureId);
  if (!current) return { error: "That adventure isn't available." };
  const changes = diffAdventureInput(current, parsed.value);
  if (Object.keys(changes).length === 0) return { error: "Nothing changed yet." };
  const { error } = await supabase
    .from("adventure_feedback")
    .insert({ adventure_id: adventureId, user_id: user.id, kind: "edit", changes });
  if (error) return { error: feedbackError(error) };
  revalidatePath("/adventures");
  return { ok: true };
}

export async function reportAdventureProblem(
  adventureId: string,
  reason: string,
  note: string
): Promise<Result> {
  const { supabase, user } = await authed();
  if (!(PROBLEM_REASONS as readonly string[]).includes(reason)) return { error: "Pick what's wrong." };
  const { error } = await supabase.from("adventure_feedback").insert({
    adventure_id: adventureId,
    user_id: user.id,
    kind: "problem",
    reason,
    note: String(note ?? "").trim().slice(0, 1000) || null,
  });
  if (error) return { error: feedbackError(error) };
  revalidatePath("/adventures");
  return { ok: true };
}

/** Admin: apply a suggested edit (merged over the CURRENT entry, so changes
 *  made since it was suggested survive), or close / dismiss an item. */
export async function resolveAdventureFeedback(
  feedbackId: string,
  decision: "accepted" | "dismissed"
): Promise<Result> {
  const { supabase } = await authed();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) return { error: "Only an admin can handle this." };
  const { data } = await supabase
    .from("adventure_feedback")
    .select("adventure_id, kind, changes, status")
    .eq("id", feedbackId)
    .maybeSingle();
  const f = data as {
    adventure_id: string;
    kind: "edit" | "problem";
    changes: Partial<AdventureInput> | null;
    status: string;
  } | null;
  if (!f || f.status !== "open") return { error: "That was already handled." };
  if (decision === "accepted" && f.kind === "edit" && f.changes) {
    const current = await loadInput(supabase, f.adventure_id);
    if (!current) return { error: "That adventure no longer exists." };
    const merged = parseAdventureInput({ ...current, ...f.changes });
    if (!merged.ok) return { error: merged.error };
    const { error } = await supabase
      .from("adventures")
      .update(toRow(merged.value))
      .eq("id", f.adventure_id);
    if (error) return { error: error.message };
    if (f.changes.prerequisites) {
      const perr = await writePrereqs(supabase, f.adventure_id, merged.value.prerequisites);
      if (perr) return { error: `Prerequisites failed: ${perr}` };
    }
  }
  const { error } = await supabase.rpc("resolve_adventure_feedback", {
    p_id: feedbackId,
    p_status: decision,
  });
  if (error) return { error: error.message };
  revalidatePath("/adventures");
  revalidatePath("/notifications");
  return { ok: true };
}
