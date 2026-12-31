// ---------------------------------------------------------------------------
// What you have: gear (/adventures/gear) and certificates (/levels/certificates),
// and what an adventure needs. Only big things are gear; a headlamp or snacks go
// under "Also bring" and never count against you. Never a lock. Pure, tested.
// ---------------------------------------------------------------------------

import type { AdventureCategory } from "./adventures";

// ---- Gear ---------------------------------------------------------------------

export const GEAR_GROUPS = [
  {
    name: "Camping",
    items: [
      { key: "tent", name: "Tent or shelter" },
      { key: "sleep", name: "Sleeping bag and pad" },
      { key: "stove", name: "Camp stove" },
      { key: "pack", name: "Overnight backpack" },
      { key: "bear_can", name: "Bear canister" },
    ],
  },
  {
    name: "Snow and ice",
    items: [
      { key: "xc_skis", name: "Cross-country skis" },
      { key: "alpine_skis", name: "Downhill skis" },
      { key: "snowboard", name: "Snowboard" },
      { key: "touring", name: "Touring skis or splitboard" },
      { key: "snowshoes", name: "Snowshoes" },
      { key: "microspikes", name: "Microspikes" },
      { key: "axe", name: "Ice axe and crampons" },
      { key: "avalanche", name: "Avalanche beacon, shovel and probe" },
    ],
  },
  {
    name: "Climbing",
    items: [
      { key: "climb_shoes", name: "Climbing shoes" },
      { key: "harness", name: "Harness and belay device" },
      { key: "helmet", name: "Climbing helmet" },
      { key: "rope", name: "Climbing rope" },
      { key: "draws", name: "Quickdraws" },
      { key: "trad", name: "Cams and nuts" },
    ],
  },
  {
    name: "Bikes",
    items: [
      { key: "road_bike", name: "Road bike" },
      { key: "gravel_bike", name: "Gravel or hybrid bike" },
      { key: "mtb", name: "Mountain bike" },
    ],
  },
  {
    name: "Water",
    items: [
      { key: "kayak", name: "Kayak or canoe" },
      { key: "ww_boat", name: "Whitewater kayak or raft" },
      { key: "sup", name: "Paddleboard" },
      { key: "pfd", name: "Life jacket" },
      { key: "surfboard", name: "Surfboard" },
      { key: "wetsuit", name: "Wetsuit" },
      { key: "snorkel", name: "Mask, snorkel and fins" },
      { key: "scuba", name: "Scuba gear" },
    ],
  },
] as const;
export const GEAR = GEAR_GROUPS.flatMap((g) => g.items as readonly { key: string; name: string }[]);

/** Needs that more than one thing covers. They can be needed, not owned. */
const EITHER = [
  { key: "bike", name: "Bike", of: ["road_bike", "gravel_bike", "mtb"] },
  { key: "downhill", name: "Skis or a snowboard", of: ["alpine_skis", "snowboard", "touring"] },
  { key: "boat", name: "Kayak, canoe or paddleboard", of: ["kayak", "ww_boat", "sup"] },
];
/** Everything an adventure can ask for. */
export const NEEDS = [...EITHER.map(({ key, name }) => ({ key, name })), ...GEAR];

export const gearName = (key: string): string => NEEDS.find((g) => g.key === key)?.name ?? key;
const known = (list: ReadonlyArray<{ key: string }>, raw: unknown): string[] =>
  Array.isArray(raw) ? list.filter((g) => raw.includes(g.key)).map((g) => g.key) : [];
export const cleanGear = (raw: unknown): string[] => known(GEAR, raw);
export const cleanNeeds = (raw: unknown): string[] => known(NEEDS, raw);

type Trip = {
  category: AdventureCategory;
  estDurationMinutes: number | null;
  climbGrade?: string | null;
  skillMax?: number | null;
};

/** What this type of outing usually takes, so nobody has to fill it in for every one. */
export function usualGear(a: Trip): string[] {
  const overnight = (a.estDurationMinutes ?? 0) > 1440;
  const camp = a.category === "camp" || overnight ? ["tent", "sleep", "stove", ...(overnight ? ["pack"] : [])] : [];
  return cleanNeeds([...camp, ...own(a)]);
}
function own(a: Trip): string[] {
  switch (a.category) {
    case "bike":
      return [a.skillMax && a.skillMax >= 3 ? "mtb" : "bike"];
    case "triathlon":
      return ["bike"];
    case "ski":
      return ["xc_skis"];
    case "downhill":
      return ["downhill"];
    case "climb":
      return a.climbGrade ? ["climb_shoes", "harness", "helmet", "rope"] : [];
    case "paddle":
      return [a.skillMax && a.skillMax >= 2 ? "ww_boat" : "boat", "pfd"];
    case "surf":
      return ["surfboard"];
    case "dive":
      return ["scuba"];
    default:
      return [];
  }
}

/** null = the usual gear for its type; [] = nothing. */
export const gearFor = (a: Trip & { gear: string[] | null }): string[] => a.gear ?? usualGear(a);

export const hasGear = (need: string, mine: readonly string[]): boolean =>
  mine.includes(need) || !!EITHER.find((e) => e.key === need)?.of.some((k) => mine.includes(k));
export const missingGear = (needs: string[], mine: readonly string[]): string[] => needs.filter((k) => !hasGear(k, mine));
/** What ticking a need on an adventure adds; one that several things cover has to be picked on the gear page. */
export const canTick = (need: string): boolean => GEAR.some((g) => g.key === need);

// ---- Certificates ----------------------------------------------------------------

export type CertificateKind = { key: string; name: string; /** How long it usually lasts, where that's fixed. */ months?: number };
/** `months` only where an official source says so (docs/SKILL-BASELINES.md). */
export const CERTIFICATES: CertificateKind[] = [
  { key: "first_aid", name: "First aid and CPR", months: 24 },
  { key: "wfa", name: "Wilderness First Aid" },
  { key: "wfr", name: "Wilderness First Responder", months: 24 },
  { key: "avalanche1", name: "Avalanche Level 1" },
  { key: "avalanche2", name: "Avalanche Level 2" },
  { key: "open_water", name: "Open Water Diver" },
  { key: "advanced_diver", name: "Advanced Open Water Diver" },
  { key: "swiftwater", name: "Swiftwater rescue" },
  { key: "boating", name: "Boating license or safety card" },
  { key: "lifeguard", name: "Lifeguard" },
  { key: "skydiving", name: "Skydiving license" },
  { key: "drone", name: "Drone pilot (Part 107)", months: 24 },
  { key: "hunter", name: "Hunter education" },
];
/** Your own, with a name you type. */
export const OTHER = "other";
export const isCertificateKind = (v: unknown): v is string => v === OTHER || CERTIFICATES.some((c) => c.key === v);
export const cleanCertificates = (raw: unknown): string[] => known(CERTIFICATES, raw);
/** The higher one counts as the lower one too. */
const ALSO: Record<string, string> = { avalanche2: "avalanche1", advanced_diver: "open_water", wfr: "wfa" };

export type Certificate = {
  id: string;
  kind: string;
  /** Only for "other". */
  name: string | null;
  /** YYYY-MM-DD */
  earnedOn: string | null;
  /** null = doesn't expire. */
  expiresOn: string | null;
  /** The reminder about this expiry date was dismissed. */
  dismissed: boolean;
};

export const certificateName = (c: { kind: string; name?: string | null }): string =>
  c.name || (CERTIFICATES.find((k) => k.key === c.kind)?.name ?? "Certificate");

export const REMIND_DAYS = 60;
export type CertificateState = "current" | "soon" | "expired";
/** Good through its last day. */
export function certificateState(c: Pick<Certificate, "expiresOn">, today: string): CertificateState {
  if (!c.expiresOn) return "current";
  if (c.expiresOn < today) return "expired";
  return (Date.parse(c.expiresOn) - Date.parse(today)) / 86400000 <= REMIND_DAYS ? "soon" : "current";
}

/** The day it runs out if it lasts the usual time. */
export function usualExpiry(kind: string, earnedOn: string): string | null {
  const months = CERTIFICATES.find((c) => c.key === kind)?.months;
  if (!months || !/^\d{4}-\d{2}-\d{2}$/.test(earnedOn)) return null;
  const [y, m, d] = earnedOn.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  // The 31st of a month without one, or 29 February, is that month's last day.
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** Does the person hold it? "expired" when they only did. */
export function holds(need: string, mine: Certificate[], today: string): "yes" | "expired" | "no" {
  const fits = mine.filter((c) => c.kind === need || ALSO[c.kind] === need);
  if (fits.some((c) => certificateState(c, today) !== "expired")) return "yes";
  return fits.length ? "expired" : "no";
}

/** Soonest to run out first; ones that don't expire last. */
export const byExpiry = (a: Certificate, b: Certificate): number =>
  (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999") || certificateName(a).localeCompare(certificateName(b));

/** The ones to remind about: running out soon or already out, unless dismissed. */
export const toRenew = (mine: Certificate[], today: string): Certificate[] =>
  mine.filter((c) => !c.dismissed && certificateState(c, today) !== "current").sort(byExpiry);

/** Certificates it takes that they don't hold, or that ran out. */
export const lackingCertificates = (a: { certificates: string[] }, mine: Certificate[], todayStr: string): string[] =>
  a.certificates.filter((k) => holds(k, mine, todayStr) !== "yes");
