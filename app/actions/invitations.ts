"use server";

// ---------------------------------------------------------------------------
// Invitations server actions (migration 0084). An invitation is an activity a
// person or community posts to invite others (friends / a community / nearby
// people / anyone). Visibility is enforced in the DB (RLS + SECURITY DEFINER
// RPCs); these actions only shape data. Joining copies the invitation into the
// viewer's own calendar as a personal activity (with their reminders).
//
// NOTE: "use server" — only async functions may be exported. Pure helpers live
// in lib/domain/invitations.ts.
// ---------------------------------------------------------------------------

import { addDays } from "date-fns";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { archiveActivity } from "@/app/actions/activities";
import { readHomeCity } from "@/lib/supabase/home-city";
import { createClient } from "@/lib/supabase/server";
import { parseActivityTemplateForm } from "@/lib/domain/activity-template-parse";
import {
  isAudience,
  isLocationKind,
  changesInViewerZone,
  invitationCopyNotes,
  inViewerZone,
  mapInvitationRow,
  parseMinLevel,
  roughPoint,
  type Invitation,
  type InvitationActivityNotice,
  type InvitationChangeNotice,
  type InvitationCommunity,
  type LocationKind,
} from "@/lib/domain/invitations";
import { invalidateBackfillCache } from "@/lib/domain/backfill";
import { buildTagMap, type TagMap } from "@/lib/domain/tags";
import { generateInstances } from "@/lib/domain/rhythms";
import { moveClock, moveSchedule } from "@/lib/domain/time-zones";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { remindersSchema, type Reminder } from "@/lib/validators/reminder";
import type { Rhythm } from "@/lib/validators/rhythm";

const HORIZON_DAYS = 400;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type Result = { error: string } | { ok: true };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** The caller's own clock, which online invitations are shown on. */
async function myZone(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  return (data as { timezone: string | null } | null)?.timezone || "UTC";
}

// --- reads -------------------------------------------------------------------

/** Open ones the caller can see. Distances, and which Nearby ones reach them, go by their saved city. */
export async function getAvailableInvitations(): Promise<Invitation[]> {
  const { supabase, user } = await authed();
  const [{ data, error }, zone] = await Promise.all([
    readHomeCity().then((c) =>
      supabase.rpc("get_available_invitations", { p_lat: c?.lat ?? null, p_lng: c?.lng ?? null })
    ),
    myZone(supabase, user.id),
  ]);
  if (error) {
    console.error("get_available_invitations failed", error.message);
    return [];
  }
  const today = todayInTimeZone(zone);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) =>
    inViewerZone(mapInvitationRow(r), zone, today)
  );
}

export async function getMyInvitationCommunities(): Promise<InvitationCommunity[]> {
  const { supabase } = await authed();
  const { data, error } = await supabase.rpc("get_my_invitation_communities");
  if (error) return [];
  return ((data ?? []) as Array<{
    id: string;
    name: string;
    kind: string;
    can_host: boolean;
  }>).map((c) => ({ id: c.id, name: c.name, kind: c.kind, canHost: c.can_host }));
}

export async function getInvitationAttendees(
  invitationId: string
): Promise<Array<{ userId: string; name: string }>> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_invitation_attendees", {
    p_invitation_id: invitationId,
  });
  return ((data ?? []) as Array<{
    user_id: string;
    display_name: string | null;
    username: string | null;
  }>).map((r) => ({
    userId: r.user_id,
    name: r.display_name ?? (r.username ? `@${r.username}` : "Someone"),
  }));
}

// --- asking to join, and chats (migration 0113) -------------------------------

const plain = (message: string) => message.charAt(0).toUpperCase() + message.slice(1) + ".";

export async function askToJoinInvitation(invitationId: string, ask: boolean): Promise<Result> {
  const { supabase } = await authed();
  const { error } = await supabase.rpc("ask_to_join_invitation", { p_id: invitationId, p_ask: ask });
  return error ? { error: plain(error.message) } : { ok: true };
}

export async function answerInvitationRequest(
  invitationId: string,
  userId: string,
  accept: boolean
): Promise<Result> {
  const { supabase } = await authed();
  const { error } = await supabase.rpc("answer_invitation_request", {
    p_id: invitationId,
    p_user: userId,
    p_accept: accept,
  });
  return error ? { error: plain(error.message) } : { ok: true };
}

export async function getInvitationRequests(
  invitationId: string
): Promise<Array<{ userId: string; name: string; declined: boolean }>> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_invitation_requests", { p_id: invitationId });
  return ((data ?? []) as Array<{ user_id: string; name: string; status: string }>).map((r) => ({
    userId: r.user_id,
    name: r.name,
    declined: r.status === "declined",
  }));
}

/** The caller's chats that have messages. threadId null = everyone going; else
 *  the private one between that person and the host. */
export async function getInvitationChats(
  invitationId: string
): Promise<Array<{ threadId: string | null; name: string; unread: boolean }>> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_invitation_chats", { p_id: invitationId });
  return ((data ?? []) as Array<{ thread_user_id: string | null; name: string; unread: boolean }>).map((r) => ({
    threadId: r.thread_user_id,
    name: r.name,
    unread: r.unread,
  }));
}

export type InvitationMessage = { id: string; senderId: string; senderName: string; body: string };

/** Reading a chat also clears its notice. */
export async function readInvitationMessages(
  invitationId: string,
  threadId: string | null
): Promise<InvitationMessage[]> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("read_invitation_messages", { p_id: invitationId, p_thread: threadId });
  return ((data ?? []) as Array<{ id: string; sender_id: string; sender_name: string; body: string }>).map((m) => ({
    id: m.id,
    senderId: m.sender_id,
    senderName: m.sender_name,
    body: m.body,
  }));
}

export async function sendInvitationMessage(
  invitationId: string,
  threadId: string | null,
  body: string
): Promise<Result> {
  const { supabase } = await authed();
  const text = String(body ?? "").trim().slice(0, 2000);
  if (!text) return { error: "Write something first." };
  const { error } = await supabase.rpc("send_invitation_message", {
    p_id: invitationId,
    p_thread: threadId,
    p_body: text,
  });
  return error ? { error: plain(error.message) } : { ok: true };
}

// --- create / edit -----------------------------------------------------------

function parseInvitationForm(
  formData: FormData
): { error: string } | { row: Record<string, unknown>; details: string | null; people: string[] } {
  const base = parseActivityTemplateForm(formData);
  if ("error" in base) return base;
  if (base.scheduledTimes.length === 0) {
    return { error: "Invitations need a time — add at least one time of day." };
  }

  const startDate = String(formData.get("startDate") ?? "").trim();
  if (!DATE_RE.test(startDate)) return { error: "Pick a start date." };
  const endRaw = String(formData.get("endDate") ?? "").trim();
  let endDate: string | null = DATE_RE.test(endRaw) ? endRaw : null;
  if (endDate && endDate < startDate) {
    return { error: "End date can't be before the start date." };
  }
  if (base.rhythm.type === "single" && !endDate) endDate = startDate;

  const locationKind = formData.get("locationKind");
  if (!isLocationKind(locationKind)) return { error: "Pick a public place, online or a private place." };
  const locationName =
    locationKind === "online" ? "Online" : String(formData.get("locationName") ?? "").trim();
  if (!locationName) return { error: locationKind === "private" ? "Add the area." : "Add a location." };
  if (locationName.length > 500) return { error: "Location is too long (max 500)." };
  const details =
    locationKind === "public" ? null : String(formData.get("locationDetails") ?? "").trim() || null;
  if (details && details.length > 500) return { error: "The link or directions are too long (max 500)." };
  if (locationKind !== "public" && !details)
    return { error: locationKind === "online" ? "Add the link or where to join." : "Add where to go." };
  // A time in another zone can land on another day, and one activity has one
  // day for all its times.
  if (locationKind === "online" && base.scheduledTimes.length > 1)
    return { error: "Online invitations take one time of day. Post another for the other time." };

  const latRaw = String(formData.get("latitude") ?? "").trim();
  const lngRaw = String(formData.get("longitude") ?? "").trim();
  const lat = latRaw ? Number(latRaw) : null;
  const lng = lngRaw ? Number(lngRaw) : null;
  const hasCoords =
    locationKind !== "online" &&
    lat !== null &&
    lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
  if (locationKind === "public" && !hasCoords) return { error: "Pin the place on the map." };
  if (locationKind === "private" && !hasCoords) return { error: "Find the zip code or city first." };
  const point = hasCoords
    ? locationKind === "private"
      ? roughPoint(lat as number, lng as number)
      : { lat: lat as number, lng: lng as number }
    : null;

  // Several audiences may be picked (migration 0090); "Anyone" already
  // includes everyone, so it stands alone.
  let audiences = Array.from(
    new Set(formData.getAll("audiences").map(String).filter(isAudience))
  );
  if (audiences.includes("public")) audiences = ["public"];
  if (audiences.includes("friends")) audiences = audiences.filter((a) => a !== "people");
  if (audiences.length === 0) return { error: "Pick who to invite." };
  const people = audiences.includes("people")
    ? Array.from(new Set(formData.getAll("people").map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v))))
    : [];
  if (audiences.includes("people") && people.length === 0) return { error: "Pick at least one friend." };

  const hostCommunityId =
    String(formData.get("hostCommunityId") ?? "").trim() || null;
  let audienceCommunityIds: string[] = [];
  if (audiences.includes("community")) {
    audienceCommunityIds = hostCommunityId
      ? [hostCommunityId]
      : Array.from(
          new Set(
            formData
              .getAll("audienceCommunityIds")
              .map((v) => String(v).trim())
              .filter(Boolean)
          )
        );
    if (audienceCommunityIds.length === 0) {
      return { error: "Pick at least one community to invite." };
    }
  }
  if (hostCommunityId && (audiences.includes("friends") || audiences.includes("people"))) {
    return { error: "A community invitation can't target friends — pick Community, Nearby, or Anyone." };
  }

  let radiusKm: number | null = null;
  if (audiences.includes("nearby")) {
    if (!hasCoords) {
      return { error: "Nearby invitations need a place." };
    }
    const r = Number(String(formData.get("radiusKm") ?? ""));
    if (!Number.isFinite(r) || r <= 0 || r > 1000) {
      return { error: "Pick how far away people can be." };
    }
    radiusKm = r;
  }

  const minLevel = parseMinLevel(formData.get("minLevelSkill"), formData.get("minLevel"));

  const capRaw = String(formData.get("capacity") ?? "").trim();
  let capacity: number | null = null;
  if (capRaw) {
    const c = parseInt(capRaw, 10);
    if (!Number.isFinite(c) || c < 1 || c > 10000) {
      return { error: "Spots must be between 1 and 10000 (or blank for no limit)." };
    }
    capacity = c;
  }

  return {
    row: {
      name: base.name,
      notes: base.notes,
      rhythm: base.rhythm,
      start_date: startDate,
      end_date: endDate,
      scheduled_times: base.scheduledTimes,
      scheduled_end_times: base.scheduledEndTimes,
      default_skill_tags: base.tags,
      location_kind: locationKind,
      location_name: locationName,
      latitude: point?.lat ?? null,
      longitude: point?.lng ?? null,
      audiences,
      audience_community_ids: audienceCommunityIds,
      radius_km: radiusKm,
      min_level: minLevel?.level ?? null,
      min_level_skill: minLevel?.skill ?? null,
      capacity,
      join_mode: formData.get("joinMode") === "approval" ? "approval" : "open",
      host_community_id: hostCommunityId,
    },
    details,
    people,
  };
}

/** The hidden link / directions and the chosen friends live off the row. */
async function saveExtras(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invitationId: string,
  parsed: { details: string | null; people: string[] }
): Promise<string | null> {
  const { error } = await supabase.rpc("set_invitation_extras", {
    p_id: invitationId,
    p_details: parsed.details,
    p_people: parsed.people,
  });
  return error ? plain(error.message) : null;
}

export async function createInvitationFormAction(
  _prev: Result | null,
  formData: FormData
): Promise<Result> {
  const { supabase, user } = await authed();
  const parsed = parseInvitationForm(formData);
  if ("error" in parsed) return parsed;
  // Posted from an adventure (0097): link it, if it's an approved one.
  let adventureId: string | null = null;
  const rawAdv = String(formData.get("adventureId") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(rawAdv)) {
    const { data: adv } = await supabase
      .from("adventures")
      .select("id")
      .eq("id", rawAdv)
      .eq("status", "approved")
      .maybeSingle();
    if (!adv) return { error: "That adventure isn't available to share." };
    adventureId = rawAdv;
  }
  const { data: posted, error } = await supabase
    .from("invitations")
    .insert({
      ...parsed.row,
      host_user_id: user.id,
      adventure_id: adventureId,
      time_zone: parsed.row.location_kind === "online" ? await myZone(supabase, user.id) : null,
    })
    .select("id")
    .single();
  if (error || !posted) {
    return {
      error: error?.message.includes("row-level security")
        ? "You don't have permission to post that invitation."
        : (error?.message ?? "Couldn't post it."),
    };
  }
  const extras = await saveExtras(supabase, (posted as { id: string }).id, parsed);
  if (extras) {
    // Without its link or its friends it's no use to anyone.
    await supabase.from("invitations").delete().eq("id", (posted as { id: string }).id);
    return { error: extras };
  }
  // Whoever posts it is going, also when a community hosts it; leaving doesn't
  // affect the invitation. If this fails the invitation still stands, with
  // "+ Add to my calendar".
  const r = await copyInvitationToCalendar(supabase, user.id, (posted as { id: string }).id, []);
  if ("error" in r) console.error("adding own invitation to calendar failed:", r.error);
  revalidatePath("/");
  revalidatePath("/friends/invitations");
  return { ok: true };
}

export async function updateInvitationFormAction(
  invitationId: string,
  _prev: Result | null,
  formData: FormData
): Promise<Result> {
  const { supabase, user } = await authed();
  const parsed = parseInvitationForm(formData);
  if ("error" in parsed) return parsed;
  const [{ data: beforeData }, detailsBefore] = await Promise.all([
    supabase.from("invitations").select(COPIED_COLS).eq("id", invitationId).maybeSingle(),
    readDetails(supabase, invitationId),
  ]);
  const before = beforeData as unknown as CopiedRow | null;
  // The host (person/community) is fixed after creation.
  const { host_community_id: _ignored, ...edited } = parsed.row;
  void _ignored;
  // The times stay in the zone they were posted in, whoever edits them.
  const row: Record<string, unknown> = {
    ...edited,
    time_zone:
      edited.location_kind === "online" ? (before?.time_zone ?? (await myZone(supabase, user.id))) : null,
  };
  const { error, count } = await supabase
    .from("invitations")
    .update({ ...row, updated_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", invitationId);
  if (error) return { error: error.message };
  if (count === 0) return { error: "You can't edit this invitation." };
  const extras = await saveExtras(supabase, invitationId, parsed);
  if (extras) return { error: extras };
  // Attendees are asked before their copy changes; whoever made the edit isn't,
  // so their own copy just follows.
  const changed = changedFields(before, row);
  if (detailsBefore !== parsed.details) changed.add("details");
  if (changed.size > 0) {
    const r = await syncCopy(supabase, user.id, invitationId, changed);
    if ("error" in r) console.error("updating own copy failed:", r.error);
    revalidatePath("/");
  }
  revalidatePath("/friends/invitations");
  return { ok: true };
}

export async function cancelInvitation(invitationId: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error, count } = await supabase
    .from("invitations")
    .update({ archived_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", invitationId);
  if (error) return { error: error.message };
  if (count === 0) return { error: "You can't cancel this invitation." };
  // Off the canceller's own calendar too; everyone else gets a notice.
  const { data: att } = await supabase
    .from("invitation_attendees")
    .select("activity_id")
    .eq("invitation_id", invitationId)
    .eq("user_id", user.id)
    .maybeSingle();
  const mine = (att as { activity_id: string | null } | null)?.activity_id;
  if (mine) {
    await archiveActivity(mine);
    revalidatePath("/");
  }
  revalidatePath("/friends/invitations");
  return { ok: true };
}

// --- join / leave ------------------------------------------------------------

function parseReminders(formData: FormData): Reminder[] {
  const days = formData.getAll("reminderDays");
  const hours = formData.getAll("reminderHours");
  const mins = formData.getAll("reminderMinutes");
  const n = Math.min(days.length, hours.length, mins.length);
  const clamp = (v: FormDataEntryValue, max: number) => {
    const x = parseInt(String(v), 10);
    return Number.isFinite(x) ? Math.min(Math.max(x, 0), max) : 0;
  };
  const out: Reminder[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      days: clamp(days[i], 30),
      hours: clamp(hours[i], 23),
      minutes: clamp(mins[i], 59),
    });
  }
  return out;
}

/** Copy an invitation onto the caller's calendar (with their reminders) and
 *  RSVP. Recurring invitations that already started begin from today. */
export async function addInvitationToCalendarFormAction(
  invitationId: string,
  _prev: Result | null,
  formData: FormData
): Promise<Result> {
  const { supabase, user } = await authed();

  const reminders = remindersSchema.safeParse(parseReminders(formData));
  if (!reminders.success) return { error: "Invalid reminders." };
  const r = await copyInvitationToCalendar(supabase, user.id, invitationId, reminders.data);
  if ("error" in r) return r;
  revalidatePath("/friends/invitations");
  revalidatePath("/adventures");
  revalidatePath("/");
  return { ok: true };
}

async function copyInvitationToCalendar(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  invitationId: string,
  reminders: Reminder[]
): Promise<Result> {
  const { data: inv } = await supabase
    .from("invitations")
    .select(
      `${COPIED_COLS}, archived_at, adventure_id`
    )
    .eq("id", invitationId)
    .maybeSingle();
  if (!inv) return { error: "Invitation not found." };
  const zone = await myZone(supabase, userId);
  const i = onMyClock(
    inv as unknown as CopiedRow & { archived_at: string | null; adventure_id: string | null },
    zone
  );
  if (i.archived_at) return { error: "This invitation was cancelled." };

  // Already going with a live calendar copy → nothing to do.
  const { data: existing } = await supabase
    .from("invitation_attendees")
    .select("activity_id")
    .eq("invitation_id", invitationId)
    .eq("user_id", userId)
    .maybeSingle();
  if ((existing as { activity_id: string | null } | null)?.activity_id) {
    return { ok: true };
  }

  const today = new Date().toISOString().slice(0, 10);
  const isSingle = i.rhythm.type === "single";
  const startDate = !isSingle && i.start_date < today ? today : i.start_date;
  const endDate = i.end_date;
  if (endDate && endDate < startDate) {
    return { error: "This invitation has already ended." };
  }

  const tags = i.default_skill_tags ?? [];
  const notes = invitationCopyNotes(i.location_kind, i.location_name, null, i.notes);

  const { data: activity, error: aerr } = await supabase
    .from("activities")
    .insert({
      user_id: userId,
      name: i.name,
      notes,
      rhythm: i.rhythm,
      start_date: startDate,
      end_date: endDate,
      default_skill_tags: tags,
      scheduled_times: i.scheduled_times ?? [],
      scheduled_end_times: i.scheduled_end_times ?? [],
      reminders,
      auto_archive: isSingle,
      // Completing this copy marks the adventure done for the attendee.
      adventure_id: i.adventure_id,
    })
    .select("id")
    .single();
  if (aerr || !activity) {
    return { error: aerr?.message ?? "Could not add it to your calendar." };
  }
  const activityId = (activity as { id: string }).id;

  const horizon = addDays(new Date(`${startDate}T00:00:00Z`), HORIZON_DAYS)
    .toISOString()
    .slice(0, 10);
  const isSpan = isSingle && endDate !== null && endDate > startDate;
  const instances = isSpan
    ? generateInstances({ type: "daily" }, { from: startDate, to: endDate as string })
    : generateInstances(i.rhythm as Parameters<typeof generateInstances>[0], {
        from: startDate,
        to: endDate && endDate < horizon ? endDate : horizon,
      });
  if (instances.length > 0) {
    await supabase.from("activity_instances").insert(
      instances.map((x) => ({
        activity_id: activityId,
        scheduled_for: x.scheduledFor,
        status: "pending" as const,
        tags,
      }))
    );
  }

  const { error: jerr } = await supabase.rpc("join_invitation", {
    p_invitation_id: invitationId,
    p_activity_id: activityId,
  });
  if (jerr) {
    // Roll back the calendar copy so a full / hidden invitation leaves no trace.
    await supabase.from("activities").delete().eq("id", activityId).eq("user_id", userId);
    return { error: jerr.message.includes("full") ? "This invitation is full." : plain(jerr.message) };
  }
  // The link or directions can only be read once going.
  const details = await readDetails(supabase, invitationId);
  if (details)
    await supabase
      .from("activities")
      .update({ notes: invitationCopyNotes(i.location_kind, i.location_name, details, i.notes) })
      .eq("id", activityId);
  return { ok: true };
}

/** Un-RSVP. Archives (not deletes) the calendar copy, so any history stays. */
export async function leaveInvitation(invitationId: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { data: row } = await supabase
    .from("invitation_attendees")
    .select("activity_id")
    .eq("invitation_id", invitationId)
    .eq("user_id", user.id)
    .maybeSingle();
  const activityId = (row as { activity_id: string | null } | null)?.activity_id;
  const { error } = await supabase
    .from("invitation_attendees")
    .delete()
    .eq("invitation_id", invitationId)
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  // Same path as the Archive button: archives + drops future pending
  // occurrences (past history stays) + clears the backfill cache.
  if (activityId) await archiveActivity(activityId);
  revalidatePath("/friends/invitations");
  revalidatePath("/");
  return { ok: true };
}

// --- change notices (migration 0086) ------------------------------------------
// When a host edits / cancels an invitation, a DB trigger writes a pending
// notice for each attendee. These actions list them and let the attendee apply
// the changes to their calendar copy, remove a cancelled one, or keep theirs.

export async function getMyInvitationChangeNotices(): Promise<InvitationChangeNotice[]> {
  const { supabase, user } = await authed();
  const { data: notices, error } = await supabase
    .from("invitation_change_notices")
    .select("id, invitation_id, kind, changes, updated_at")
    .is("resolved_at", null)
    .order("updated_at", { ascending: false });
  // Degrades to empty if 0086 isn't applied.
  if (error || !notices || notices.length === 0) return [];
  const rows = notices as Array<{
    id: string;
    invitation_id: string;
    kind: "updated" | "cancelled";
    changes: InvitationChangeNotice["changes"];
    updated_at: string;
  }>;
  const invIds = Array.from(new Set(rows.map((r) => r.invitation_id)));

  const [{ data: invs }, { data: atts }] = await Promise.all([
    supabase
      .from("invitations")
      .select(`id, ${COPIED_COLS}`)
      .in("id", invIds),
    supabase
      .from("invitation_attendees")
      .select("invitation_id, activity_id")
      .eq("user_id", user.id)
      .in("invitation_id", invIds),
  ]);
  const invById = new Map(
    ((invs ?? []) as unknown as Array<CopiedRow & { id: string }>).map((i) => [i.id, i])
  );
  const zone = await myZone(supabase, user.id);
  const myToday = todayInTimeZone(zone);
  const actByInv = new Map(
    ((atts ?? []) as Array<{ invitation_id: string; activity_id: string | null }>).map(
      (a) => [a.invitation_id, a.activity_id]
    )
  );

  // Host labels (community name, else the person) — via a SECURITY DEFINER
  // read (0087), since the attendee may not be allowed to read the host profile.
  const { data: labels } = await supabase.rpc("get_invitation_host_labels", {
    p_ids: invIds,
  });
  const hostLabelById = new Map(
    ((labels ?? []) as Array<{ invitation_id: string; host_label: string }>).map(
      (l) => [l.invitation_id, l.host_label]
    )
  );

  // Each live copy's next upcoming occurrence → "Open on my calendar" target.
  const activityIds = [...actByInv.values()].filter(Boolean) as string[];
  const today = new Date().toISOString().slice(0, 10);
  const nextByActivity = new Map<string, string>();
  const liveActivities = new Set<string>();
  if (activityIds.length) {
    const [{ data: acts }, { data: next }] = await Promise.all([
      supabase.from("activities").select("id").in("id", activityIds).is("archived_at", null),
      supabase
        .from("activity_instances")
        .select("activity_id, scheduled_for")
        .in("activity_id", activityIds)
        .gte("scheduled_for", today)
        .order("scheduled_for", { ascending: true }),
    ]);
    for (const a of (acts ?? []) as Array<{ id: string }>) liveActivities.add(a.id);
    for (const n of (next ?? []) as Array<{ activity_id: string; scheduled_for: string }>) {
      if (!nextByActivity.has(n.activity_id)) nextByActivity.set(n.activity_id, n.scheduled_for);
    }
  }

  return rows.map((r) => {
    const inv = invById.get(r.invitation_id);
    const activityId = actByInv.get(r.invitation_id) ?? null;
    const live = activityId !== null && liveActivities.has(activityId);
    return {
      id: r.id,
      invitationId: r.invitation_id,
      kind: r.kind,
      changes: inv
        ? changesInViewerZone(
            r.changes ?? {},
            { ...scheduleOf(inv), timeZone: inv.time_zone },
            zone,
            myToday
          )
        : (r.changes ?? {}),
      updatedAt: r.updated_at,
      invitationName: inv?.name ?? "An invitation",
      hostLabel: hostLabelById.get(r.invitation_id) ?? "The host",
      activityId: live ? activityId : null,
      nextDate: live && activityId ? nextByActivity.get(activityId) ?? null : null,
    };
  });
}

async function loadPendingNotice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  noticeId: string
) {
  const { data } = await supabase
    .from("invitation_change_notices")
    .select("id, invitation_id, kind, changes, resolved_at")
    .eq("id", noticeId)
    .maybeSingle();
  const n = data as {
    id: string;
    invitation_id: string;
    kind: "updated" | "cancelled";
    changes: Record<string, unknown>;
    resolved_at: string | null;
  } | null;
  if (!n || n.resolved_at) return null;
  return n;
}

async function resolveNotice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  noticeId: string,
  resolution: "applied" | "removed" | "kept"
) {
  await supabase
    .from("invitation_change_notices")
    .update({ resolved_at: new Date().toISOString(), resolution })
    .eq("id", noticeId);
}

/** Copy the invitation's CHANGED fields onto the attendee's calendar copy.
 *  Untouched fields (and their reminders) stay as the attendee set them. If
 *  the schedule changed, future pending occurrences are regenerated; past
 *  history is never touched. */
export async function applyInvitationChange(noticeId: string): Promise<Result> {
  const { supabase, user } = await authed();
  const notice = await loadPendingNotice(supabase, noticeId);
  if (!notice) return { error: "This update was already handled." };
  if (notice.kind !== "updated") return { error: "Nothing to apply." };
  const r = await syncCopy(
    supabase,
    user.id,
    notice.invitation_id,
    new Set(Object.keys(notice.changes ?? {}))
  );
  if ("error" in r) return r;
  await resolveNotice(supabase, noticeId, "applied");
  revalidatePath("/notifications");
  revalidatePath("/");
  return { ok: true };
}

const COPIED_COLS =
  "name, notes, rhythm, start_date, end_date, scheduled_times, scheduled_end_times, default_skill_tags, location_name, location_kind, time_zone";
type CopiedRow = {
  name: string;
  notes: string | null;
  rhythm: Rhythm;
  start_date: string;
  end_date: string | null;
  scheduled_times: string[];
  scheduled_end_times: string[];
  default_skill_tags: string[];
  location_name: string;
  location_kind: LocationKind;
  time_zone: string | null;
};

const scheduleOf = (r: CopiedRow) => ({
  rhythm: r.rhythm,
  startDate: r.start_date,
  endDate: r.end_date,
  scheduledTimes: r.scheduled_times ?? [],
  scheduledEndTimes: r.scheduled_end_times ?? [],
});
/** An invitation with its schedule on someone's own clock. */
function onMyClock<T extends CopiedRow>(r: T, zone: string): T {
  const s = moveSchedule(scheduleOf(r), r.time_zone, zone, todayInTimeZone(zone));
  return {
    ...r,
    rhythm: s.rhythm,
    start_date: s.startDate,
    end_date: s.endDate,
    scheduled_times: s.scheduledTimes,
    scheduled_end_times: s.scheduledEndTimes,
  };
}

/** The link or directions, or null while the caller may not see them. */
async function readDetails(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invitationId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("invitation_details")
    .select("body")
    .eq("invitation_id", invitationId)
    .maybeSingle();
  return (data as { body: string } | null)?.body ?? null;
}

/** Which parts of a calendar copy an edit touches, named like the notices'. */
function changedFields(before: CopiedRow | null, after: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  if (!before) return out;
  const names: Record<keyof CopiedRow, string> = {
    name: "name",
    notes: "notes",
    rhythm: "rhythm",
    start_date: "start_date",
    end_date: "end_date",
    scheduled_times: "times",
    scheduled_end_times: "times",
    default_skill_tags: "tags",
    location_name: "location",
    location_kind: "location",
    time_zone: "zone",
  };
  // Postgres reorders jsonb keys, so compare with them sorted.
  const text = (v: unknown) =>
    JSON.stringify(v ?? null, (_k, x: unknown) =>
      x && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
        : x
    );
  for (const [col, field] of Object.entries(names))
    if (text(before[col as keyof CopiedRow]) !== text(after[col])) out.add(field);
  return out;
}

/** Bring the changed fields of an invitation onto someone's own calendar copy. */
async function syncCopy(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  invitationId: string,
  changed: ReadonlySet<string>
): Promise<Result> {
  const [{ data: invData }, { data: att }, details, zone] = await Promise.all([
    supabase
      .from("invitations")
      .select(COPIED_COLS)
      .eq("id", invitationId)
      .maybeSingle(),
    supabase
      .from("invitation_attendees")
      .select("activity_id")
      .eq("invitation_id", invitationId)
      .eq("user_id", userId)
      .maybeSingle(),
    readDetails(supabase, invitationId),
    myZone(supabase, userId),
  ]);
  const inv = invData ? onMyClock(invData as unknown as CopiedRow, zone) : null;
  const activityId = (att as { activity_id: string | null } | null)?.activity_id ?? null;
  if (!inv) return { error: "Invitation not found." };
  if (!activityId) return { error: "It's no longer on your calendar." };

  const { data: actData } = await supabase
    .from("activities")
    .select("id, start_date, default_skill_tags, archived_at")
    .eq("id", activityId)
    .eq("user_id", userId)
    .maybeSingle();
  const act = actData as {
    id: string;
    start_date: string;
    default_skill_tags: string[];
    archived_at: string | null;
  } | null;
  if (!act || act.archived_at) return { error: "It's no longer on your calendar." };

  const patch: Record<string, unknown> = {};
  if (changed.has("name")) patch.name = inv.name;
  if (changed.has("notes") || changed.has("location") || changed.has("details")) {
    patch.notes = invitationCopyNotes(inv.location_kind, inv.location_name, details, inv.notes);
  }
  if (changed.has("tags")) patch.default_skill_tags = inv.default_skill_tags ?? [];
  // Online, a new time can land on another day, so all of it moves together.
  const timing = ["rhythm", "start_date", "end_date", "times", "zone"].some((f) => changed.has(f));
  const together = changed.has("zone") || (inv.time_zone !== null && timing);
  if (changed.has("times") || together) {
    patch.scheduled_times = inv.scheduled_times ?? [];
    patch.scheduled_end_times = inv.scheduled_end_times ?? [];
  }
  const today = new Date().toISOString().slice(0, 10);
  const scheduleChanged =
    together || changed.has("rhythm") || changed.has("start_date") || changed.has("end_date");
  let startDate = act.start_date;
  if (scheduleChanged) {
    const isSingle = inv.rhythm.type === "single";
    startDate = !isSingle && inv.start_date < today ? today : inv.start_date;
    patch.rhythm = inv.rhythm;
    patch.start_date = startDate;
    patch.end_date = inv.end_date;
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from("activities").update(patch).eq("id", activityId);
    if (error) return { error: error.message };
  }

  if (scheduleChanged || changed.has("tags")) {
    const tags = (patch.default_skill_tags as string[] | undefined) ?? act.default_skill_tags ?? [];
    await supabase
      .from("activity_instances")
      .delete()
      .eq("activity_id", activityId)
      .eq("status", "pending")
      .gte("scheduled_for", today);

    const from = startDate > today ? startDate : today;
    const horizon = addDays(new Date(`${from}T00:00:00Z`), HORIZON_DAYS)
      .toISOString()
      .slice(0, 10);
    const end = inv.end_date;
    const isSpan = inv.rhythm.type === "single" && end !== null && end > inv.start_date;
    const generated =
      end !== null && end < from
        ? []
        : isSpan
          ? generateInstances({ type: "daily" }, { from, to: end as string })
          : inv.rhythm.type === "single"
            ? inv.start_date >= today
              ? [{ scheduledFor: inv.start_date }]
              : []
            : generateInstances(inv.rhythm, { from, to: end && end < horizon ? end : horizon });

    // Don't duplicate a day that already has a (completed/missed) occurrence.
    const { data: kept } = await supabase
      .from("activity_instances")
      .select("scheduled_for")
      .eq("activity_id", activityId)
      .gte("scheduled_for", today);
    const taken = new Set(((kept ?? []) as Array<{ scheduled_for: string }>).map((k) => k.scheduled_for));
    const rows = generated
      .filter((g) => !taken.has(g.scheduledFor))
      .map((g) => ({
        activity_id: activityId,
        scheduled_for: g.scheduledFor,
        status: "pending" as const,
        tags,
      }));
    if (rows.length > 0) await supabase.from("activity_instances").insert(rows);
    invalidateBackfillCache(userId);
  }
  return { ok: true };
}

/** Keep the calendar copy as-is (ignore the host's change / cancellation). */
export async function keepInvitationCopy(noticeId: string): Promise<Result> {
  const { supabase } = await authed();
  const notice = await loadPendingNotice(supabase, noticeId);
  if (!notice) return { error: "This update was already handled." };
  await resolveNotice(supabase, noticeId, "kept");
  revalidatePath("/notifications");
  return { ok: true };
}

/** Remove a cancelled invitation from the calendar (archives the copy). */
export async function removeCancelledInvitation(noticeId: string): Promise<Result> {
  const { supabase } = await authed();
  const notice = await loadPendingNotice(supabase, noticeId);
  if (!notice) return { error: "This update was already handled." };
  const res = await leaveInvitation(notice.invitation_id);
  if ("error" in res) return res;
  await resolveNotice(supabase, noticeId, "removed");
  revalidatePath("/notifications");
  return { ok: true };
}

// --- activity notices (migration 0088) ----------------------------------------
// "New invitation for you" (fanned out to friends / community members on
// create) and "someone joined / left your invitation" (to the host).

export async function getMyInvitationActivityNotices(): Promise<InvitationActivityNotice[]> {
  const { supabase, user } = await authed();
  const [{ data, error }, zone] = await Promise.all([
    supabase.rpc("get_invitation_activity_notices"),
    myZone(supabase, user.id),
  ]);
  // Degrades to empty if 0088 isn't applied.
  if (error || !data) return [];
  return (
    data as Array<{
      id: string;
      invitation_id: string;
      kind: InvitationActivityNotice["kind"];
      created_at: string;
      invitation_name: string;
      start_date: string;
      location_name: string;
      actor_label: string;
      attendee_count: number;
      capacity: number | null;
      cancelled: boolean;
      first_time: string | null;
      time_zone: string | null;
      to_group: boolean;
    }>
  ).map((r) => ({
    id: r.id,
    invitationId: r.invitation_id,
    kind: r.kind,
    createdAt: r.created_at,
    invitationName: r.invitation_name,
    startDate:
      r.time_zone && r.first_time
        ? moveClock(r.start_date, r.first_time, r.time_zone, zone).date
        : r.start_date,
    toGroup: r.to_group,
    locationName: r.location_name,
    actorLabel: r.actor_label,
    attendeeCount: r.attendee_count ?? 0,
    capacity: r.capacity,
    cancelled: !!r.cancelled,
  }));
}

/** Dismiss one notice, or (no id) all of the caller's notices. */
export async function dismissInvitationActivityNotices(noticeId?: string): Promise<Result> {
  const { supabase, user } = await authed();
  let q = supabase
    .from("invitation_activity_notices")
    .update({ dismissed_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("dismissed_at", null);
  if (noticeId) q = q.eq("id", noticeId);
  const { error } = await q;
  if (error) return { error: error.message };
  revalidatePath("/notifications");
  return { ok: true };
}

/** The viewer's tag colors, for invitation cards rendered outside the
 *  Invitations page (e.g. a community page's Invitations tab). */
export async function getMyInvitationTagMap(): Promise<TagMap> {
  const { supabase } = await authed();
  const { data } = await supabase.from("tags").select("id, name, color").is("archived_at", null);
  return buildTagMap((data ?? []) as Array<{ id: string; name: string; color: string }>);
}

// ---------------------------------------------------------------------------
// Per-user mute for "new invitation" notices (migration 0091). Read in its own
// tolerant query so a missing column reads as the default (on).
// ---------------------------------------------------------------------------

export async function getNewInvitationNoticesEnabled(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase
    .from("profiles")
    .select("notify_new_invitations")
    .eq("id", user.id)
    .maybeSingle();
  if (error || !data) return true;
  return (data as { notify_new_invitations?: boolean }).notify_new_invitations !== false;
}

export async function setNewInvitationNoticesEnabled(on: boolean): Promise<Result> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase
    .from("profiles")
    .update({ notify_new_invitations: Boolean(on) })
    .eq("id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/settings/notifications");
  return { ok: true };
}
