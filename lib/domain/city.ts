// The one place a person's distances are measured from (migration 0124). They
// type it; the device is never asked where it is.

export type City = { name: string; lat: number; lng: number };

/** One row of a place search, as OpenStreetMap's Nominatim sends it. */
export type PlaceRow = {
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: Record<string, string | undefined>;
};

/** "Anchorage, Alaska" in the US, "Lyon, France" elsewhere. About 1 km precise, which is plenty. */
export function cityFrom(row: PlaceRow): City | null {
  const a = row.address ?? {};
  const town = a.city ?? a.town ?? a.village ?? a.municipality ?? a.hamlet ?? row.name;
  const lat = Number(row.lat);
  const lng = Number(row.lon);
  if (!town || !row.lat || !row.lon || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const rest = a.country_code === "us" ? a.state : a.country;
  const round = (n: number) => Math.round(n * 100) / 100;
  return { name: [town, rest].filter(Boolean).join(", ").slice(0, 120), lat: round(lat), lng: round(lng) };
}

/** Matches to choose from, each name once. */
export function citiesFrom(rows: PlaceRow[]): City[] {
  const out = new Map<string, City>();
  for (const r of rows) {
    const c = cityFrom(r);
    if (c && !out.has(c.name)) out.set(c.name, c);
  }
  return [...out.values()];
}

/** The part before the comma, for small buttons. */
export const shortCity = (c: City): string => c.name.split(",")[0];

/** The states and countries a typed word could mean: ones that start with it first. */
export function areasMatching(areas: string[], typed: string): string[] {
  const q = typed.trim().toLowerCase();
  const starts = areas.filter((a) => a.toLowerCase().startsWith(q));
  return [...starts, ...areas.filter((a) => !starts.includes(a) && a.toLowerCase().includes(q))];
}
