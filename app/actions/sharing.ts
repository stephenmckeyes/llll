// ---------------------------------------------------------------------------
// Server actions for the sharing layer (migration 0011 — activity_shares).
//
// A share is one row: "owner shared activity A with friend B" (read-only,
// per-activity, per-friend, revocable). The owner controls everything:
//   - shareActivity / unshareActivity — start or revoke a share.
//   - setShareProgress — toggle whether the friend also sees the owner's
//     completion history (true) or just the template/schedule (false).
//   - getShareState — list the owner's active activities + which are
//     shared with a given friend (drives the per-friend Share modal).
//
// The recipient side reads ONLY through the get_shared_with_me() SECURITY
// DEFINER RPC, which returns exactly what's shared WITH the caller and
// nothing else. Friends can view + copy, never edit. Insert is additionally
// gated by RLS (must own the activity AND have an accepted friendship).
// ---------------------------------------------------------------------------

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSocialOverview } from "@/app/actions/friends";
import { allRows } from "@/lib/supabase/all-rows";
import { createClient } from "@/lib/supabase/server";
import type { Rhythm } from "@/lib/validators/rhythm";

// ---------------------------------------------------------------------------
// Owner side
// ---------------------------------------------------------------------------

export type ShareableActivity = {
  id: string;
  name: string;
  /** Currently shared with the friend this state was fetched for. */
  shared: boolean;
  /** When shared, whether the owner's progress is included. */
  shareProgress: boolean;
  /** Fields below are for the share modal's Group by / Search
   *  controls (matching Total View). Rhythm feeds "Group by rhythm";
   *  default_skill_tags feeds "Group by tag"; track_on_grid feeds
   *  "Group by status" (Active · On grid vs Active · Off grid).
   *  scheduled_times is passed alongside rhythm so the group's label
   *  matches how the activity appears elsewhere (e.g. "Multi daily"). */
  rhythm: Rhythm;
  defaultSkillTags: string[];
  scheduledTimes: string[];
  /** Parallel to scheduledTimes (migration 0032). "" = no end. */
  scheduledEndTimes: string[];
  trackOnGrid: boolean;
};

// getShareState — the caller's active (non-archived) activities annotated
// with whether each is currently shared with `friendId`. Used to render the
// per-friend "Share rhythms" modal with the right toggles pre-checked.
export async function getShareState(
  friendId: string
): Promise<ShareableActivity[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: activities }, { data: shares }] = await Promise.all([
    supabase
      .from("activities")
      .select(
        "id, name, rhythm, default_skill_tags, scheduled_times, scheduled_end_times, track_on_grid"
      )
      .eq("user_id", user.id)
      .is("archived_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("activity_shares")
      .select("activity_id, share_progress")
      .eq("owner_id", user.id)
      .eq("shared_with_id", friendId),
  ]);

  const shareMap = new Map(
    ((shares ?? []) as Array<{ activity_id: string; share_progress: boolean }>).map(
      (s) => [s.activity_id, s.share_progress]
    )
  );

  type Row = {
    id: string;
    name: string;
    rhythm: Rhythm;
    default_skill_tags: string[] | null;
    scheduled_times: string[] | null;
    scheduled_end_times: string[] | null;
    track_on_grid: boolean;
  };
  return ((activities ?? []) as Row[]).map((a) => ({
    id: a.id,
    name: a.name,
    shared: shareMap.has(a.id),
    shareProgress: shareMap.get(a.id) ?? true,
    rhythm: a.rhythm,
    defaultSkillTags: a.default_skill_tags ?? [],
    scheduledTimes: a.scheduled_times ?? [],
    scheduledEndTimes: a.scheduled_end_times ?? [],
    trackOnGrid: a.track_on_grid,
  }));
}

// getActivityFriends — the caller's friends, and which of them already have this
// activity. For the Share button on an activity.
export async function getActivityFriends(
  activityId: string
): Promise<{ friends: Array<{ id: string; name: string }>; shared: string[] }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [social, { data: shares }] = await Promise.all([
    getSocialOverview(),
    supabase.from("activity_shares").select("shared_with_id").eq("owner_id", user.id).eq("activity_id", activityId),
  ]);
  return {
    friends: social
      .filter((s) => s.status === "accepted")
      .map((s) => ({ id: s.otherId, name: s.otherDisplayName || s.otherUsername || "A friend" })),
    shared: ((shares ?? []) as Array<{ shared_with_id: string }>).map((s) => s.shared_with_id),
  };
}

// shareActivity — share one activity with a friend. `shareProgress`
// defaults to true (friend can follow along). Idempotent on the unique
// (activity_id, shared_with_id) constraint. RLS enforces that the caller
// owns the activity and has an accepted friendship with the recipient.
//
// When the INSERT actually creates a row (i.e. not a re-share of
// something the friend already had), we also drop a
// `is_share_notification=true` message into the chat so the friend
// sees the same "check-in panel" the ask-for-help flow uses, minus
// the red urgency. Re-shares don't spam.
export async function shareActivity(
  activityId: string,
  friendId: string,
  shareProgress: boolean = true
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("activity_shares").insert({
    activity_id: activityId,
    owner_id: user.id,
    shared_with_id: friendId,
    share_progress: shareProgress,
  });
  const wasNew = !error;
  // 23505 = unique violation (already shared) → treat as success.
  if (error && error.code !== "23505") return { error: error.message };

  if (wasNew) {
    // Best-effort: look up the activity name to embed in the chat
    // notification. If the lookup fails for any reason (RLS, deleted
    // in a race) we just skip the message — the share still counts.
    const { data: act } = await supabase
      .from("activities")
      .select("name")
      .eq("id", activityId)
      .maybeSingle();
    const name = (act as { name?: string } | null)?.name;
    if (name) {
      await supabase.from("messages").insert({
        sender_id: user.id,
        recipient_id: friendId,
        body: "",
        quoted_activity_id: activityId,
        quoted_activity_name: name,
        is_share_notification: true,
      });
      revalidatePath(`/friends/${friendId}/chat`);
      revalidatePath("/notifications");
    }
  }

  revalidatePath("/friends");
  return { ok: true };
}

// setShareProgress — flip the "share my progress" flag on an existing
// share. Owner only (RLS).
export async function setShareProgress(
  activityId: string,
  friendId: string,
  shareProgress: boolean
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("activity_shares")
    .update({ share_progress: shareProgress })
    .eq("owner_id", user.id)
    .eq("activity_id", activityId)
    .eq("shared_with_id", friendId);
  if (error) return { error: error.message };

  return { ok: true };
}

// unshareActivity — revoke a share. Owner only (RLS).
export async function unshareActivity(
  activityId: string,
  friendId: string
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("activity_shares")
    .delete()
    .eq("owner_id", user.id)
    .eq("activity_id", activityId)
    .eq("shared_with_id", friendId);
  if (error) return { error: error.message };

  revalidatePath("/friends");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Recipient side
// ---------------------------------------------------------------------------

export type SharedActivity = {
  shareId: string;
  activityId: string;
  ownerId: string;
  ownerUsername: string | null;
  ownerDisplayName: string | null;
  shareProgress: boolean;
  name: string;
  notes: string | null;
  /** Where it happens, in the owner's words (0129). A group's too, since 0131. */
  place?: string | null;
  rhythm: Rhythm;
  priority: number;
  scheduledTimes: string[];
  /** Parallel to scheduledTimes (migration 0032). "" = no end. */
  scheduledEndTimes: string[];
  defaultSkillTags: string[];
  startDate: string;
  endDate: string | null;
  archivedAt: string | null;
  /** Total View bucket (migration 0095, mirrors the owner's own — 0094):
   *  active = still on their calendar, archived = they saved it to Archive,
   *  past = everything else. Undefined (community, pre-migration) falls back
   *  to archivedAt (archived vs active). */
  bucket?: "active" | "past" | "archived";
  createdAt: string;
  /** Migration 0059/0060 — "auto-drop when past". Only community-owned
   *  activities populate this (personal shares don't carry it); undefined
   *  reads as false. Drives the shared DayList's visibleOnDay drop rule. */
  /** Migration 0061 — community-owned completion model: 'collective' (any
   *  permitted member marks the shared occurrence) vs 'aggregate' (each
   *  member marks their own; occurrence shows an N/M fraction). Only
   *  community-owned activities populate this; undefined reads as
   *  'collective'. */
  completionType?: "collective" | "aggregate";
  /** Migration 0062 — community-owned full-option parity with personal.
   *  Only community-owned activities populate these (friend shares omit
   *  them); they round-trip the community add/edit form. */
  reminders?: Array<{ days: number; hours: number; minutes: number }>;
  trackOnGrid?: boolean;
};

// getSharedWithMe — every rhythm shared WITH the caller, via the
// get_shared_with_me() SECURITY DEFINER RPC. Returns the full activity
// definition (so it can be displayed read-only and copied) plus the
// owner's safe fields and the share's settings — and ONLY rows where the
// caller is the recipient.
// A dated occurrence of a shared rhythm, returned by the
// get_shared_instances_with_me RPC. Only present for shares where the owner
// turned ON "share my progress" (and the activity isn't archived) — so a
// template-only or archived share contributes NO instances.
export type SharedInstance = {
  ownerId: string;
  activityId: string;
  instanceId: string;
  scheduledFor: string;
  status: "pending" | "completed" | "missed" | "skipped" | "shifted";
  completionCount: number;
  /** One YYYY-MM-DD per live completion, in the OWNER's timezone so it
   *  matches the day the owner sees on their own dashboard. Used by the
   *  friend dropdown to place each completion on its own day for
   *  frequency rhythms. Added in migration 0019. Falls back to an empty
   *  array on older RPC deployments. */
  completionDates: string[];
  /** Owner's post-hoc reflection about this occurrence, shown read-only
   *  in the friend view. NULL / empty = no comment. Added in migration
   *  0020. Falls back to null on older RPC deployments. */
  comment: string | null;
  /** Where, on just this day; "" = the usual place doesn't count (0129). */
  place?: string | null;
};

// getSharedInstancesWithMe — occurrences (+ completion state) of every
// rhythm shared WITH the caller within [from, to]. Read-only; gated to
// share_progress=true, non-archived activities by the RPC. The caller
// filters by ownerId to scope to one friend.
export async function getSharedInstancesWithMe(
  from: string,
  to: string
): Promise<SharedInstance[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await allRows((a, z) =>
    supabase.rpc("get_shared_instances_with_me", {
      p_from: from,
      p_to: to,
    })
      .order("scheduled_for")
        .order("instance_id")
      .range(a, z)
  );
  const rows = (data ?? []) as Array<{
    owner_id: string;
    activity_id: string;
    instance_id: string;
    scheduled_for: string;
    status: string;
    completion_count: number;
    completion_dates?: string[] | null;
    comment?: string | null;
    place?: string | null;
  }>;
  return rows.map((r) => ({
    ownerId: r.owner_id,
    activityId: r.activity_id,
    instanceId: r.instance_id,
    scheduledFor: r.scheduled_for,
    status: r.status as SharedInstance["status"],
    completionCount: r.completion_count,
    completionDates: r.completion_dates ?? [],
    comment: r.comment ?? null,
    place: r.place ?? null,
  }));
}

export async function getSharedWithMe(): Promise<SharedActivity[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data }, { data: profile }] = await Promise.all([
    supabase.rpc("get_shared_with_me"),
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
  ]);
  // Buckets for the friend Total View (0095). Tolerant: no buckets → the
  // view falls back to archived vs active.
  const tz = (profile as { timezone?: string | null } | null)?.timezone ?? "UTC";
  let today: string;
  try {
    today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    today = new Date().toISOString().slice(0, 10);
  }
  const { data: bucketRows } = await supabase.rpc("get_shared_activity_buckets", {
    p_today: today,
  });
  const bucketById = new Map<string, "active" | "past" | "archived">(
    ((bucketRows ?? []) as Array<{ activity_id: string; bucket: string }>).map((b) => [
      b.activity_id,
      b.bucket === "archived" || b.bucket === "past" ? b.bucket : ("active" as const),
    ])
  );
  const rows = (data ?? []) as Array<{
    share_id: string;
    activity_id: string;
    owner_id: string;
    owner_username: string | null;
    owner_display_name: string | null;
    share_progress: boolean;
    name: string;
    notes: string | null;
    rhythm: Rhythm;
    priority: number;
    scheduled_times: string[] | null;
    scheduled_end_times: string[] | null;
    default_skill_tags: string[] | null;
    start_date: string;
    end_date: string | null;
    archived_at: string | null;
    created_at: string;
    place?: string | null;
  }>;

  return rows.map((r) => ({
    shareId: r.share_id,
    activityId: r.activity_id,
    ownerId: r.owner_id,
    ownerUsername: r.owner_username,
    ownerDisplayName: r.owner_display_name,
    shareProgress: r.share_progress,
    name: r.name,
    notes: r.notes,
    place: r.place ?? null,
    rhythm: r.rhythm,
    priority: r.priority,
    scheduledTimes: r.scheduled_times ?? [],
    scheduledEndTimes: r.scheduled_end_times ?? [],
    defaultSkillTags: r.default_skill_tags ?? [],
    startDate: r.start_date,
    endDate: r.end_date,
    archivedAt: r.archived_at,
    bucket: bucketById.get(r.activity_id),
    createdAt: r.created_at,
  }));
}

// ---------------------------------------------------------------------------
// Daily-total sharing (migration 0079) — share your per-day completion count
// (#/#) with a friend WITHOUT revealing the activities themselves.
// ---------------------------------------------------------------------------

export type FriendDailyTotal = { day: string; completed: number; total: number };

// Whether the caller currently shares their daily total with this friend.
export async function getDailyTotalShareState(
  friendId: string
): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase
    .from("daily_total_shares")
    .select("owner_id")
    .eq("owner_id", user.id)
    .eq("shared_with_id", friendId)
    .maybeSingle();
  return !!data;
}

// Turn daily-total sharing with a friend on or off.
export async function setDailyTotalShare(
  friendId: string,
  on: boolean
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (on) {
    const { error } = await supabase
      .from("daily_total_shares")
      .insert({ owner_id: user.id, shared_with_id: friendId });
    // 23505 = already shared → treat as success.
    if (error && error.code !== "23505") return { error: error.message };
  } else {
    const { error } = await supabase
      .from("daily_total_shares")
      .delete()
      .eq("owner_id", user.id)
      .eq("shared_with_id", friendId);
    if (error) return { error: error.message };
  }
  revalidatePath("/friends");
  revalidatePath(`/friends/${friendId}`);
  return { ok: true };
}

// A friend's per-day completion totals, if they've shared their total with the
// caller (aggregate counts only — no activity details). Empty if not shared.
export async function getFriendDailyTotals(
  friendId: string,
  from: string,
  to: string
): Promise<FriendDailyTotal[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase.rpc("get_friend_daily_totals", {
    p_owner_id: friendId,
    p_from: from,
    p_to: to,
  });
  return ((data ?? []) as Array<{ day: string; completed: number; total: number }>).map(
    (r) => ({ day: r.day, completed: r.completed, total: r.total })
  );
}
