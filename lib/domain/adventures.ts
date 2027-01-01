// ---------------------------------------------------------------------------
// Adventures (migration 0096) — shared types, labels, validation and
// formatting. Validation here guards every submit/edit server-side; the
// client form uses the same limits.
// ---------------------------------------------------------------------------

import { z } from "zod";

import { formatClimb } from "./cardio";
import { certificateName, cleanCertificates, cleanNeeds, gearFor, gearName } from "./kit";
import { cleanRaces, raceName, type RaceKey } from "./races";
import { GRADES } from "./sports";
import { stepRange, stepSkillsOf } from "./steps";

export const ADVENTURE_CATEGORIES = [
  "hike",
  "climb",
  "run",
  "bike",
  "paddle",
  "swim",
  "ski",
  "triathlon",
  "downhill",
  "surf",
  "dive",
  "skydive",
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
  ski: "🎿 Cross-country ski",
  triathlon: "🏅 Triathlon",
  downhill: "⛷️ Ski or snowboard",
  surf: "🏄 Surf",
  dive: "🤿 Dive",
  skydive: "🪂 Skydiving",
  camp: "🏕 Camp",
  wildlife: "🦬 Wildlife",
  scenic: "🌅 Scenic",
  other: "✨ Other",
};

/** What it's called on its chip: a hiking trail shown as a run says so. */
export const typeLabel = (a: Pick<Adventure, "category" | "trailRun">) =>
  a.trailRun ? "🏃 Trail run" : CATEGORY_LABEL[a.category];

const STATES = new Set(
  (
    "Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,Florida,Georgia,Hawaii,Idaho,Illinois," +
    "Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri," +
    "Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma," +
    "Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington," +
    "West Virginia,Wisconsin,Wyoming"
  ).split(",")
);

export const isState = (area: string) => STATES.has(area);

/** The state or country an adventure is in, from its place name. The first ones, all near Anchorage, don't say. */
export function areaOf(a: { locationLabel: string; lat: number; lng: number }): string {
  const parts = a.locationLabel.split(",").map((s) => s.trim());
  const state = parts.findLast((s) => STATES.has(s));
  if (state) return state;
  if (a.lat > 51 && a.lng < -129) return "Alaska";
  const last = parts[parts.length - 1];
  return parts.length > 1 && last && !/\d/.test(last) ? last : "Elsewhere";
}

export const ADVENTURE_SKILLS = ["beginner", "intermediate", "advanced", "expert"] as const;
export type AdventureSkill = (typeof ADVENTURE_SKILLS)[number];
export const SKILL_LABEL: Record<AdventureSkill, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
};

export type AdventureStatus = "pending" | "approved" | "rejected";

// --- conditions + feedback (migration 0098) ----------------------------------

/** What was there on a day (0112), most serious first. Lasting terrain such as
 *  cliffs is a terrain check instead (terrain.ts). */
export const HAZARDS = [
  { key: "closed", emoji: "⛔", name: "Closed" },
  { key: "avalanche", emoji: "🏔️", name: "Avalanche danger" },
  { key: "wildlife", emoji: "🐻", name: "Dangerous wildlife" },
  { key: "water", emoji: "🌊", name: "High or fast water" },
  { key: "rockfall", emoji: "🪨", name: "Falling or loose rock" },
  { key: "ice", emoji: "🧊", name: "Ice or deep snow" },
  { key: "blocked", emoji: "🪵", name: "Blocked or washed out" },
  { key: "lost", emoji: "🧭", name: "Hard to follow" },
  { key: "other", emoji: "⚠️", name: "Something else" },
] as const;
export type Hazard = (typeof HAZARDS)[number]["key"];
const HERE: Partial<Record<AdventureCategory, string[]>> = {
  skydive: ["closed", "other"],
  surf: ["closed", "wildlife", "water", "other"],
  dive: ["closed", "wildlife", "water", "other"],
  downhill: ["closed", "avalanche", "rockfall", "ice", "other"],
};
/** The ones to ask about: trail hazards mean nothing at a beach or a drop zone. */
export const hazardsFor = (category: AdventureCategory) => {
  const only = HERE[category];
  return only ? HAZARDS.filter((h) => only.includes(h.key)) : HAZARDS;
};
/** Going alone is a bad idea or not possible, whatever the entry says. */
export const neverSolo = (category: AdventureCategory) =>
  ["climb", "paddle", "surf", "dive", "downhill", "skydive"].includes(category);
export const hazardLabel = (k: Hazard) => {
  const h = HAZARDS.find((x) => x.key === k)!;
  return `${h.emoji} ${h.name}`;
};
/** Known hazards only, most serious first, no repeats. */
export const cleanHazards = (raw: unknown): Hazard[] =>
  Array.isArray(raw) ? HAZARDS.filter((h) => raw.includes(h.key)).map((h) => h.key) : [];

/** null = not reporting; [] = "no hazards seen", which picking one replaces. */
export function toggleHazard(now: Hazard[] | null, k: Hazard): Hazard[] | null {
  const next = now?.includes(k) ? now.filter((x) => x !== k) : [...(now ?? []), k];
  return next.length ? cleanHazards(next) : null;
}

export type HazardReport = { on: string; hazards: Hazard[] };
/** Every hazard reported recently with its latest day. One person seeing nothing
 *  doesn't cancel what another saw. null = no recent report. */
export function recentHazards(
  reports: HazardReport[],
  today: string
): { on: string; list: Array<{ hazard: Hazard; on: string }> } | null {
  const fresh = reports.filter((r) => isFreshCondition(r.on, today));
  if (fresh.length === 0) return null;
  const last = (rs: HazardReport[]) => rs.reduce((m, r) => (r.on > m ? r.on : m), "");
  return {
    on: last(fresh),
    list: HAZARDS.flatMap(({ key }) => {
      const on = last(fresh.filter((r) => r.hazards.includes(key)));
      return on ? [{ hazard: key, on }] : [];
    }),
  };
}

/** Older reports still show in the detail, but not as "current". */
export const CONDITION_FRESH_DAYS = 14;

/** "today", "yesterday", "5 days ago" — both YYYY-MM-DD. */
export function daysAgoLabel(day: string, today: string): string {
  const n = daysBetween(day, today);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  return `${n} days ago`;
}
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
export function isFreshCondition(day: string, today: string): boolean {
  return daysBetween(day, today) <= CONDITION_FRESH_DAYS;
}

export const PROBLEM_REASONS = [
  "unsafe",
  "closed",
  "wrong_info",
  "duplicate",
  "inappropriate",
  "other",
] as const;
export type ProblemReason = (typeof PROBLEM_REASONS)[number];
export const PROBLEM_LABEL: Record<ProblemReason, string> = {
  unsafe: "Unsafe",
  closed: "Closed or no access",
  wrong_info: "Wrong information",
  duplicate: "Duplicate",
  inappropriate: "Inappropriate",
  other: "Something else",
};

export type AdventurePrereq = {
  id: string;
  name: string;
  kind: "required" | "recommended";
};

/** One time the viewer did an adventure. */
export type Outing = {
  id: string;
  /** YYYY-MM-DD */
  on: string;
  timeSec: number | null;
  rating: number | null;
  review: string | null;
  /** A hiking trail they ran (0137). */
  ran: boolean;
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
  /** Small things to bring, in the submitter's words. */
  equipment: string[];
  /** The big things (kit.ts); null = the usual ones for its type. */
  gear: string[] | null;
  /** Certificates it takes (kit.ts). */
  certificates: string[];
  distanceKm: number | null;
  elevationGainM: number | null;
  estDurationMinutes: number | null;
  /** Climbs only: the hardest part, 5.4 to 5.15d. */
  climbGrade: string | null;
  /** The easiest and hardest step it offers (steps.ts). */
  skillMin: number | null;
  skillMax: number | null;
  minPeople: number;
  otherInfo: string | null;
  /** An organized event has an official website; its next day, when that's known; and the
   *  distances it offers (races.ts, 0136). */
  eventUrl: string | null;
  eventOn: string | null;
  races: RaceKey[];
  status: AdventureStatus;
  reviewNote: string | null;
  createdAt: string;
  prerequisites: AdventurePrereq[];
  /** Viewer-specific / aggregate (filled by the loaders). */
  /** Every time the viewer did it, newest first. */
  outings: Outing[];
  /** The latest of them. */
  doneOn: string | null;
  avgRating: number | null;
  reviewCount: number;
  doneCount: number;
  /** Condition reports from about the last two weeks (0112). */
  hazardReports: HazardReport[];
  /** A hiking trail shown as the run it also is (good-run.ts). Never saved. */
  trailRun?: true;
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
  climbGrade: z.enum(GRADES).nullable(),
  gear: z.array(z.string()).nullable().transform((xs) => (xs === null ? null : cleanNeeds(xs))),
  certificates: z.array(z.string()).transform(cleanCertificates),
  skillMin: z.number().int().min(1).max(5).nullable(),
  skillMax: z.number().int().min(1).max(5).nullable(),
  minPeople: z.coerce.number().int().min(1).max(100),
  otherInfo: optionalText(2000),
  eventUrl: optionalText(300)
    .transform((s) => s && `https://${s.replace(/^https?:\/\//i, "")}`)
    .refine((s) => s === null || (/^https:\/\/[^\s<>"]+\.[^\s<>"]+$/.test(s) && s.length <= 300), { message: "That doesn't look like a website." }),
  eventOn: optionalText(10).refine((s) => s === null || /^20\d{2}-\d{2}-\d{2}$/.test(s), { message: "Check the date." }),
  races: z.array(z.string()).transform(cleanRaces),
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

/** A date and distances only on an organized event. */
const cleanEvent = (v: Pick<AdventureInput, "eventUrl" | "eventOn" | "races">) =>
  v.eventUrl ? {} : { eventOn: null, races: [] };

/** A rating only on a type that has one, both ends set, easiest first. */
export function cleanRange(
  category: AdventureCategory,
  min: number | null,
  max: number | null
): { skillMin: number | null; skillMax: number | null } {
  const a = min ?? max;
  const b = max ?? min;
  if (a === null || b === null || stepSkillsOf(category).length === 0) return { skillMin: null, skillMax: null };
  return { skillMin: Math.min(a, b), skillMax: Math.max(a, b) };
}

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
    climbGrade: null,
    gear: null,
    certificates: [],
    skillMin: null,
    skillMax: null,
    otherInfo: null,
    eventUrl: null,
    eventOn: null,
    races: [],
    ...(raw && typeof raw === "object" ? raw : {}),
  });
  if (r.success)
    return { ok: true, value: { ...r.data, ...cleanRange(r.data.category, r.data.skillMin, r.data.skillMax), ...cleanEvent(r.data) } };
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
    eventUrl: "Website",
    eventOn: "Next date",
  };
  if (field === "lat" || field === "lng") return { ok: false, error: "Drop a pin on the map." };
  const msg = issue?.message ?? "Check the form.";
  return {
    ok: false,
    error: typeof field === "string" && label[field] ? `${label[field]}: ${msg}` : msg,
  };
}

// --- suggested edits ----------------------------------------------------------

/** The editable fields of a catalog entry, in the form's input shape. */
export function adventureToInput(a: Adventure): AdventureInput {
  return {
    name: a.name,
    description: a.description,
    category: a.category,
    locationLabel: a.locationLabel,
    lat: a.lat,
    lng: a.lng,
    skillLevel: a.skillLevel,
    skillNotes: a.skillNotes,
    equipment: a.equipment,
    distanceKm: a.distanceKm,
    elevationGainM: a.elevationGainM,
    estDurationMinutes: a.estDurationMinutes,
    climbGrade: a.climbGrade,
    gear: a.gear,
    certificates: a.certificates,
    skillMin: a.skillMin,
    skillMax: a.skillMax,
    minPeople: a.minPeople,
    otherInfo: a.otherInfo,
    eventUrl: a.eventUrl,
    eventOn: a.eventOn,
    races: a.races,
    prerequisites: a.prerequisites.map((p) => ({ id: p.id, kind: p.kind })),
  };
}

// The form shows rounded, unit-converted numbers; ignore the drift that
// round-tripping an untouched field causes.
const DRIFT: Partial<Record<keyof AdventureInput, number>> = {
  lat: 1e-6,
  lng: 1e-6,
  distanceKm: 0.02,
  elevationGainM: 1,
  estDurationMinutes: 3,
};

function sameField(key: keyof AdventureInput, a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number")
    return Math.abs(a - b) <= (DRIFT[key] ?? 0) + 1e-9;
  if (key === "prerequisites" && Array.isArray(a) && Array.isArray(b)) {
    const norm = (xs: Array<{ id: string; kind: string }>) =>
      xs.map((x) => `${x.id}:${x.kind}`).sort().join();
    return norm(a) === norm(b);
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Only the fields `next` really changes. The pin moves as one (lat + lng). */
export function diffAdventureInput(
  current: AdventureInput,
  next: AdventureInput
): Partial<AdventureInput> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(current) as Array<keyof AdventureInput>) {
    if (!sameField(key, current[key], next[key])) out[key] = next[key];
  }
  if ("lat" in out || "lng" in out) {
    out.lat = next.lat;
    out.lng = next.lng;
  }
  // So does the rating: one end alone could cross the other.
  if ("skillMin" in out || "skillMax" in out) {
    out.skillMin = next.skillMin;
    out.skillMax = next.skillMax;
  }
  return out as Partial<AdventureInput>;
}

/** Human-readable from → to rows for the admin's review of a suggested edit. */
export function describeAdventureChanges(
  current: AdventureInput,
  changes: Partial<AdventureInput>,
  nameOf: (id: string) => string
): Array<{ label: string; from: string; to: string }> {
  const text = (key: keyof AdventureInput, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—";
    if (key === "category") return CATEGORY_LABEL[v as AdventureCategory] ?? String(v);
    if (key === "skillLevel") return SKILL_LABEL[v as AdventureSkill] ?? String(v);
    if (key === "distanceKm") return formatDistance(Number(v)) ?? "—";
    if (key === "elevationGainM") return `${v} m`;
    if (key === "estDurationMinutes") return formatDuration(Number(v)) ?? "—";
    if (key === "equipment") return (v as string[]).join(", ") || "—";
    if (key === "gear") return (v as string[]).map(gearName).join(", ") || "None";
    if (key === "certificates") return (v as string[]).map((kind) => certificateName({ kind })).join(", ") || "—";
    if (key === "races") return (v as RaceKey[]).map(raceName).join(", ") || "—";
    if (key === "prerequisites")
      return (
        (v as AdventureInput["prerequisites"]).map((p) => `${nameOf(p.id)} (${p.kind})`).join(", ") || "—"
      );
    return String(v);
  };
  const labels: Partial<Record<keyof AdventureInput, string>> = {
    name: "Name",
    description: "Description",
    category: "Type",
    locationLabel: "Where",
    skillLevel: "Skill level",
    skillNotes: "Skills needed",
    gear: "Gear",
    equipment: "Also bring",
    certificates: "Certificates",
    distanceKm: "Distance",
    elevationGainM: "Elevation gain",
    estDurationMinutes: "Length",
    climbGrade: "Hardest grade",
    minPeople: "People needed",
    otherInfo: "Good to know",
    eventUrl: "Website",
    eventOn: "Next date",
    races: "Distances",
    prerequisites: "Do these first",
  };
  const rows: Array<{ label: string; from: string; to: string }> = [];
  for (const [key, label] of Object.entries(labels) as Array<[keyof AdventureInput, string]>) {
    if (key in changes) rows.push({ label, from: text(key, current[key]), to: text(key, changes[key]) });
  }
  if (changes.skillMin !== undefined && changes.skillMax !== undefined) {
    const range = (i: Pick<AdventureInput, "category" | "skillMin" | "skillMax">) => {
      const skill = stepSkillsOf(i.category)[0];
      return skill && i.skillMin && i.skillMax ? stepRange(skill, i.skillMin, i.skillMax) : "—";
    };
    rows.push({
      label: "Rating",
      from: range(current),
      to: range({ category: changes.category ?? current.category, skillMin: changes.skillMin, skillMax: changes.skillMax }),
    });
  }
  if (changes.lat !== undefined && changes.lng !== undefined) {
    const at = (p: { lat: number; lng: number }) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
    const km = haversineKm(current, { lat: changes.lat, lng: changes.lng });
    rows.push({
      label: "Map pin",
      from: at(current),
      to: `${at({ lat: changes.lat, lng: changes.lng })} (moved ${km < 1 ? `${Math.round(km * 1000)} m` : formatDistance(km)})`,
    });
  }
  return rows;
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

type Packed = Pick<
  Adventure,
  "category" | "gear" | "equipment" | "estDurationMinutes" | "climbGrade" | "skillMax"
>;
/** The big things and the small ones: "Tent or shelter, Camp stove, headlamp". */
const packing = (a: Packed): string => [...gearFor(a).map(gearName), ...a.equipment].join(", ");

/** Notes for the calendar copy: description + where + what to bring. */
export function adventureCalendarNotes(a: Packed & Pick<Adventure, "description" | "locationLabel">): string {
  const parts = [`📍 ${a.locationLabel}`];
  if (packing(a)) parts.push(`Bring: ${packing(a)}`);
  if (a.description) parts.push(a.description);
  return parts.join("\n\n").slice(0, 2000);
}

/** Notes for an invitation: like the calendar notes, minus the place (an
 *  invitation has its own location field). */
export function adventureInvitationNotes(a: Packed & Pick<Adventure, "description">): string {
  const parts: string[] = [];
  if (packing(a)) parts.push(`Bring: ${packing(a)}`);
  if (a.description) parts.push(a.description);
  return parts.join("\n\n").slice(0, 2000);
}

/** The few numbers that say what you're in for: "3.1 mi · 1,266 ft up". */
export function adventureBasics(
  a: Pick<Adventure, "distanceKm" | "elevationGainM" | "estDurationMinutes">,
  unit: "km" | "mi"
): string {
  const parts = [
    formatDistance(a.distanceKm, unit),
    a.elevationGainM ? `${formatClimb(a.elevationGainM, unit)} up` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : (formatDuration(a.estDurationMinutes) ?? "");
}

/** Group things that start at the same place (one trailhead, many outings), so
 *  the map draws one dot that can reach all of them. */
export function groupByPlace<T extends { lat: number; lng: number }>(items: T[], withinKm = 0.15): T[][] {
  const groups: T[][] = [];
  for (const it of items) {
    const g = groups.find((x) => haversineKm(x[0], it) <= withinKm);
    if (g) g.push(it);
    else groups.push([it]);
  }
  return groups;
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
