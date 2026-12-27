// ---------------------------------------------------------------------------
// Invitations (migration 0084) — pure types, constants, and helpers shared by
// the invitations server actions and the Invitations tab UI. Kept out of the
// "use server" file (which may only export async functions).
// ---------------------------------------------------------------------------

import { SKILL_NAME, isSkillKey, type MyLevels, type SkillKey } from "@/lib/domain/levels";
import type { Rhythm } from "@/lib/validators/rhythm";

export const INVITATION_AUDIENCES = [
  "friends",
  "community",
  "nearby",
  "public",
] as const;
export type InvitationAudience = (typeof INVITATION_AUDIENCES)[number];

export const AUDIENCE_LABEL: Record<InvitationAudience, string> = {
  friends: "Friends",
  community: "Community",
  nearby: "Nearby",
  public: "Anyone",
};

/** Where it happens (0111). Only a public place has a pin and map links. */
export const LOCATION_KINDS = ["public", "online", "private"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];
export const LOCATION_KIND: Record<LocationKind, { label: string; emoji: string }> = {
  public: { label: "Public place", emoji: "📍" },
  online: { label: "Online", emoji: "💻" },
  private: { label: "Private place", emoji: "🔒" },
};
export const isLocationKind = (v: unknown): v is LocationKind =>
  (LOCATION_KINDS as readonly unknown[]).includes(v);

/** Split text so its web addresses can be tapped. Only http(s) ever links. */
export function linkParts(text: string): Array<{ text: string; href?: string }> {
  return text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/i)
    .map((t, i) => (i % 2 ? { text: t, href: t } : { text: t })) // odd = the captured address
    .filter((p) => p.text);
}

/** The level an invitation asks for (0108). Null = all levels. A recommendation
 *  to viewers, never a lock. */
export type MinLevel = { skill: SkillKey; level: number };

/** "All levels", "Hiking 35+". */
export function minLevelLabel(m: MinLevel | null): string {
  return m ? `${SKILL_NAME[m.skill]} ${m.level}+` : "All levels";
}
export function meetsMinLevel(m: MinLevel | null, mine: MyLevels): boolean {
  return m === null || (mine[m.skill] ?? 0) >= m.level;
}
/** Read a stored or submitted pair; anything else means all levels. */
export function parseMinLevel(skill: unknown, level: unknown): MinLevel | null {
  const n = Number(level);
  return isSkillKey(skill) && Number.isInteger(n) && n >= 1 && n <= 99 ? { skill, level: n } : null;
}

/** Human label for who an invitation is posted to, e.g. "Friends · Run Club ·
 *  Nearby (10 km)". Community names the viewer can't see collapse to
 *  "Community". */
export function audienceSummary(
  inv: Pick<Invitation, "audiences" | "audienceCommunityNames" | "radiusKm">
): string {
  const parts: string[] = [];
  for (const a of INVITATION_AUDIENCES) {
    if (!inv.audiences.includes(a)) continue;
    if (a === "community") {
      if (inv.audienceCommunityNames.length > 0) parts.push(...inv.audienceCommunityNames);
      else parts.push(AUDIENCE_LABEL.community);
    } else if (a === "nearby" && inv.radiusKm) {
      parts.push(`Nearby (${inv.radiusKm} km)`);
    } else {
      parts.push(AUDIENCE_LABEL[a]);
    }
  }
  return parts.join(" · ") || AUDIENCE_LABEL.friends;
}

export function isAudience(v: unknown): v is InvitationAudience {
  return (INVITATION_AUDIENCES as readonly string[]).includes(String(v));
}

export type Invitation = {
  id: string;
  hostUserId: string;
  hostName: string | null;
  hostCommunityId: string | null;
  hostCommunityName: string | null;
  name: string;
  notes: string | null;
  rhythm: Rhythm;
  startDate: string;
  endDate: string | null;
  scheduledTimes: string[];
  scheduledEndTimes: string[];
  tags: string[];
  locationKind: LocationKind;
  locationName: string;
  /** Only for a public place. */
  latitude: number | null;
  longitude: number | null;
  /** Every audience it's posted to (migration 0090) — visibility is the union. */
  audiences: InvitationAudience[];
  /** Targeted communities the viewer may know about (ids + names aligned). */
  audienceCommunityIds: string[];
  audienceCommunityNames: string[];
  radiusKm: number | null;
  minLevel: MinLevel | null;
  capacity: number | null;
  /** Everyone going, the person who posted it included. */
  attendeeCount: number;
  /** Everyone but the person who posted it: these use up the spots. */
  guestCount: number;
  iAmGoing: boolean;
  myActivityId: string | null;
  canManage: boolean;
  distanceKm: number | null;
  createdAt: string;
  /** The adventure it was posted from (migration 0097), if any. */
  adventureId?: string | null;
};

export type InvitationCommunity = {
  id: string;
  name: string;
  kind: string;
  canHost: boolean;
};

/** Map a get_available_invitations row to the camelCase Invitation shape. */
export function mapInvitationRow(r: Record<string, unknown>): Invitation {
  const num = (v: unknown) =>
    v === null || v === undefined ? null : Number(v);
  const locationKind = isLocationKind(r.location_kind) ? r.location_kind : "private";
  const onMap = locationKind === "public";
  return {
    id: String(r.id),
    hostUserId: String(r.host_user_id),
    hostName: (r.host_name as string | null) ?? null,
    hostCommunityId: (r.host_community_id as string | null) ?? null,
    hostCommunityName: (r.host_community_name as string | null) ?? null,
    name: String(r.name),
    notes: (r.notes as string | null) ?? null,
    rhythm: r.rhythm as Rhythm,
    startDate: String(r.start_date),
    endDate: (r.end_date as string | null) ?? null,
    scheduledTimes: (r.scheduled_times as string[] | null) ?? [],
    scheduledEndTimes: (r.scheduled_end_times as string[] | null) ?? [],
    tags: (r.default_skill_tags as string[] | null) ?? [],
    locationKind,
    locationName: String(r.location_name ?? ""),
    latitude: onMap ? num(r.latitude) : null,
    longitude: onMap ? num(r.longitude) : null,
    audiences: ((r.audiences as unknown[] | null) ?? []).filter(isAudience),
    audienceCommunityIds: (r.audience_community_ids as string[] | null) ?? [],
    audienceCommunityNames: (r.audience_community_names as string[] | null) ?? [],
    radiusKm: num(r.radius_km),
    minLevel: parseMinLevel(r.min_level_skill, r.min_level),
    capacity: num(r.capacity),
    attendeeCount: Number(r.attendee_count ?? 0),
    guestCount: Number(r.guest_count ?? 0),
    iAmGoing: Boolean(r.i_am_going),
    myActivityId: (r.my_activity_id as string | null) ?? null,
    canManage: Boolean(r.can_manage),
    distanceKm: onMap ? num(r.distance_km) : null,
    createdAt: String(r.created_at),
    adventureId: (r.adventure_id as string | null) ?? null,
  };
}

// --- Filtering ---------------------------------------------------------------

export type InvitationSource = "all" | "friends" | "communities" | "nearby" | "public" | "going" | "mine";

export type InvitationFilters = {
  query: string;
  source: InvitationSource;
  /** '' = any. */
  communityId: string;
  /** Only ones asking for no more than the viewer's level. */
  myLevel: boolean;
  tag: string;
  /** YYYY-MM-DD or '' — invitation must have activity on/after this date. */
  from: string;
  /** YYYY-MM-DD or '' — invitation must start on/before this date. */
  to: string;
  /** km; null = no distance limit. Only applies when the viewer shared a location. */
  maxDistanceKm: number | null;
};

export const DEFAULT_INVITATION_FILTERS: InvitationFilters = {
  query: "",
  source: "all",
  communityId: "",
  myLevel: false,
  tag: "",
  from: "",
  to: "",
  maxDistanceKm: null,
};

/** The last date an invitation has an occurrence (null = open-ended). */
export function invitationLastDate(inv: Pick<Invitation, "rhythm" | "startDate" | "endDate">): string | null {
  if (inv.endDate) return inv.endDate;
  if (inv.rhythm.type === "single") return inv.startDate;
  return null;
}

export const isFull = (i: Pick<Invitation, "capacity" | "guestCount">) =>
  i.capacity !== null && i.guestCount >= i.capacity;

/** Invitations still worth showing on an adventure: not over, and either
 *  joinable or already joined. Soonest first. */
export function openInvitations(list: Invitation[], today: string): Invitation[] {
  return list
    .filter((i) => {
      const last = invitationLastDate(i);
      return (last === null || last >= today) && (i.iAmGoing || !isFull(i));
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function filterInvitations(
  list: Invitation[],
  f: InvitationFilters,
  viewerId: string,
  myLevels: MyLevels | null = null
): Invitation[] {
  const q = f.query.trim().toLowerCase();
  return list.filter((inv) => {
    if (q) {
      const hay = [
        inv.name,
        inv.notes ?? "",
        inv.locationName,
        inv.hostName ?? "",
        inv.hostCommunityName ?? "",
        ...inv.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    switch (f.source) {
      case "friends":
        if (!inv.audiences.includes("friends")) return false;
        break;
      case "communities":
        if (!inv.audiences.includes("community") && !inv.hostCommunityId) return false;
        break;
      case "nearby":
        if (!inv.audiences.includes("nearby")) return false;
        break;
      case "public":
        if (!inv.audiences.includes("public")) return false;
        break;
      case "going":
        if (!inv.iAmGoing) return false;
        break;
      case "mine":
        if (inv.hostUserId !== viewerId && !inv.canManage) return false;
        break;
    }
    if (
      f.communityId &&
      !inv.audienceCommunityIds.includes(f.communityId) &&
      inv.hostCommunityId !== f.communityId
    )
      return false;
    if (f.myLevel && myLevels && !meetsMinLevel(inv.minLevel, myLevels)) return false;
    if (f.tag && !inv.tags.includes(f.tag)) return false;
    if (f.from) {
      const last = invitationLastDate(inv);
      if (last !== null && last < f.from) return false;
    }
    if (f.to && inv.startDate > f.to) return false;
    if (f.maxDistanceKm !== null) {
      if (inv.distanceKm === null || inv.distanceKm > f.maxDistanceKm) return false;
    }
    return true;
  });
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Notes for an attendee's calendar copy: the location line, then the
 *  invitation's own notes. */
export function invitationCopyNotes(locationName: string, notes: string | null): string {
  return [`📍 ${locationName}`, notes].filter(Boolean).join("\n");
}

// --- change notices (migration 0086) -------------------------------------------

export type InvitationTimesValue = { starts: string[]; ends: string[] };

/** Field → { from, to } as written by the notify_invitation_attendees trigger. */
export type InvitationChanges = Partial<{
  name: { from: string; to: string };
  notes: { from: string | null; to: string | null };
  rhythm: { from: Rhythm; to: Rhythm };
  start_date: { from: string; to: string };
  end_date: { from: string | null; to: string | null };
  times: { from: InvitationTimesValue; to: InvitationTimesValue };
  tags: { from: string[]; to: string[] };
  location: { from: string; to: string };
}>;

export type InvitationChangeNotice = {
  id: string;
  invitationId: string;
  kind: "updated" | "cancelled";
  changes: InvitationChanges;
  updatedAt: string;
  invitationName: string;
  hostLabel: string;
  /** The attendee's live (unarchived) calendar copy, if any. */
  activityId: string | null;
  /** Next upcoming occurrence of that copy (for "Open on my calendar"). */
  nextDate: string | null;
};

export const CHANGE_FIELD_ORDER: Array<keyof InvitationChanges> = [
  "name",
  "start_date",
  "end_date",
  "rhythm",
  "times",
  "location",
  "notes",
  "tags",
];

export const CHANGE_FIELD_LABEL: Record<keyof InvitationChanges, string> = {
  name: "Name",
  start_date: "Date",
  end_date: "End date",
  rhythm: "Repeats",
  times: "Time",
  location: "Location",
  notes: "Notes",
  tags: "Tags",
};

// --- activity notices (migration 0088) -------------------------------------------

/** 'new' = an invitation was posted to you; 'joined' / 'left' = someone
 *  added / removed YOUR invitation. */
export type InvitationActivityNotice = {
  id: string;
  invitationId: string;
  kind: "new" | "joined" | "left";
  createdAt: string;
  invitationName: string;
  startDate: string;
  locationName: string;
  /** 'new': the host (community name, else person); joined/left: the attendee. */
  actorLabel: string;
  attendeeCount: number;
  capacity: number | null;
  cancelled: boolean;
};
