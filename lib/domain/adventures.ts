// ---------------------------------------------------------------------------
// Adventures (migration 0096) — shared types, labels, validation and
// formatting. Validation here guards every submit/edit server-side; the
// client form uses the same limits.
// ---------------------------------------------------------------------------

import { z } from "zod";

export const ADVENTURE_CATEGORIES = [
  "hike",
  "climb",
  "run",
  "bike",
  "paddle",
  "swim",
  "ski",
  "camp",
  "wildlife",
  "scenic",
  "other",
] as const;
export type AdventureCategory = (typeof ADVENTURE_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<AdventureCategory, string> = {
  hike: "🥾 Hike",
  climb: "🧗 Climb",
  run: "🏃 Run",
  bike: "🚴 Bike",
  paddle: "🛶 Paddle",
  swim: "🏊 Swim",
  ski: "⛷ Ski",
  camp: "🏕 Camp",
  wildlife: "🦬 Wildlife",
  scenic: "🌅 Scenic",
  other: "✨ Other",
};

export const ADVENTURE_SKILLS = ["beginner", "intermediate", "advanced", "expert"] as const;
export type AdventureSkill = (typeof ADVENTURE_SKILLS)[number];
export const SKILL_LABEL: Record<AdventureSkill, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
};

export type AdventureStatus = "pending" | "approved" | "rejected";

export type AdventurePrereq = {
  id: string;
  name: string;
  kind: "required" | "recommended";
};

export type Adventure = {
  id: string;
  createdBy: string | null;
  name: string;
  description: string | null;
  category: AdventureCategory;
  locationLabel: string;
  lat: number;
  lng: number;
  skillLevel: AdventureSkill;
  skillNotes: string | null;
  equipment: string[];
  distanceKm: number | null;
  elevationGainM: number | null;
  estDurationMinutes: number | null;
  minPeople: number;
  otherInfo: string | null;
  status: AdventureStatus;
  reviewNote: string | null;
  createdAt: string;
  prerequisites: AdventurePrereq[];
  /** Viewer-specific / aggregate (filled by the loaders). */
  doneOn: string | null;
  avgRating: number | null;
  reviewCount: number;
  doneCount: number;
};

// --- validation --------------------------------------------------------------

const trimmed = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().max(max));
const optionalText = (max: number) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((s) => (typeof s === "string" ? s.trim() : ""))
    .pipe(z.string().max(max))
    .transform((s) => (s === "" ? null : s));
const optionalNum = (min: number, max: number) =>
  z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((v) => (v === null || v === undefined || v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), {
      message: `must be between ${min} and ${max}`,
    });

export const adventureInputSchema = z.object({
  name: trimmed(120).pipe(z.string().min(1, "Give it a name.")),
  description: optionalText(4000),
  category: z.enum(ADVENTURE_CATEGORIES),
  locationLabel: trimmed(200).pipe(z.string().min(1, "Add where it is.")),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  skillLevel: z.enum(ADVENTURE_SKILLS),
  skillNotes: optionalText(1000),
  equipment: z
    .array(z.string())
    .max(30)
    .transform((xs) =>
      Array.from(new Set(xs.map((x) => x.trim().slice(0, 60)).filter(Boolean)))
    ),
  distanceKm: optionalNum(0, 100000),
  elevationGainM: optionalNum(0, 20000).transform((v) => (v === null ? null : Math.round(v))),
  estDurationMinutes: optionalNum(1, 86400).transform((v) =>
    v === null ? null : Math.round(v)
  ),
  minPeople: z.coerce.number().int().min(1).max(100),
  otherInfo: optionalText(2000),
  prerequisites: z
    .array(
      z.object({
        id: z.string().uuid(),
        kind: z.enum(["required", "recommended"]),
      })
    )
    .max(20),
});
export type AdventureInput = z.infer<typeof adventureInputSchema>;

export function parseAdventureInput(
  raw: unknown
): { ok: true; value: AdventureInput } | { ok: false; error: string } {
  // zod requires the keys to be present even when undefined is allowed.
  const r = adventureInputSchema.safeParse({
    description: null,
    skillNotes: null,
    distanceKm: null,
    elevationGainM: null,
    estDurationMinutes: null,
    otherInfo: null,
    ...(raw && typeof raw === "object" ? raw : {}),
  });
  if (r.success) return { ok: true, value: r.data };
  const issue = r.error.issues[0];
  const field = issue?.path?.[0];
  const label: Record<string, string> = {
    name: "Name",
    locationLabel: "Location",
    lat: "Map pin",
    lng: "Map pin",
    distanceKm: "Distance",
    elevationGainM: "Elevation gain",
    estDurationMinutes: "Length",
    minPeople: "People needed",
  };
  if (field === "lat" || field === "lng") return { ok: false, error: "Drop a pin on the map." };
  const msg = issue?.message ?? "Check the form.";
  return {
    ok: false,
    error: typeof field === "string" && label[field] ? `${label[field]}: ${msg}` : msg,
  };
}

// --- formatting --------------------------------------------------------------

/** "45 min", "3 h", "2.5 h", "2 days", "1 day 6 h". */
export function formatDuration(minutes: number | null): string | null {
  if (minutes === null || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.round((minutes / 60) * 10) / 10;
    return `${h} h`;
  }
  const days = Math.floor(minutes / (24 * 60));
  const remH = Math.round((minutes - days * 24 * 60) / 60);
  return `${days} day${days === 1 ? "" : "s"}${remH > 0 ? ` ${remH} h` : ""}`;
}

export function formatDistance(km: number | null, unit: "km" | "mi" = "km"): string | null {
  if (km === null) return null;
  const v = unit === "mi" ? km / 1.609344 : km;
  const r = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${r} ${unit}`;
}

/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Required prerequisites the viewer hasn't done yet. */
export function unmetPrereqs(
  adv: Pick<Adventure, "prerequisites">,
  doneIds: ReadonlySet<string>
): AdventurePrereq[] {
  return adv.prerequisites.filter((p) => p.kind === "required" && !doneIds.has(p.id));
}

/** Notes for the calendar copy: description + where + what to bring. */
export function adventureCalendarNotes(a: Pick<
  Adventure,
  "description" | "locationLabel" | "equipment" | "lat" | "lng"
>): string {
  const parts = [`📍 ${a.locationLabel}`];
  if (a.equipment.length > 0) parts.push(`Bring: ${a.equipment.join(", ")}`);
  if (a.description) parts.push(a.description);
  return parts.join("\n\n").slice(0, 2000);
}

/** Notes for an invitation: like the calendar notes, minus the place (an
 *  invitation has its own location field). */
export function adventureInvitationNotes(a: Pick<Adventure, "description" | "equipment">): string {
  const parts: string[] = [];
  if (a.equipment.length > 0) parts.push(`Bring: ${a.equipment.join(", ")}`);
  if (a.description) parts.push(a.description);
  return parts.join("\n\n").slice(0, 2000);
}

/** Invitations have no "expert" tier; the closest is advanced. */
export function invitationSkill(s: AdventureSkill): "beginner" | "intermediate" | "advanced" {
  return s === "expert" ? "advanced" : s;
}

/** Last day of an outing that starts on `start` (YYYY-MM-DD): null when it
 *  fits in one day, else one calendar day per 24 h, rounded up. */
export function adventureEndDate(start: string, minutes: number | null): string | null {
  const days = minutes === null ? 1 : Math.ceil(minutes / 1440);
  if (days <= 1) return null;
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days - 1);
  return d.toISOString().slice(0, 10);
}
