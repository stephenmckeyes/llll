"use server";

// ---------------------------------------------------------------------------
// Place search (geocoding) for pins and for a person's city, via OpenStreetMap's
// Nominatim service — free, no API key.
//
// Nominatim's public-instance usage policy: at most ~1 request/second, an
// identifying User-Agent, cache results, and NO search-as-you-type. So this
// is called only when the user presses "Find", results are cached in memory,
// and calls are spaced ≥1s apart per server instance. Only the typed place
// text is sent — never anything about the user. If usage grows, point
// NOMINATIM_URL at a self-hosted instance or swap in a keyed provider here.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { redirect } from "next/navigation";

import { citiesFrom, type City, type PlaceRow } from "@/lib/domain/city";
import { createClient } from "@/lib/supabase/server";

export type GeocodeResult = { label: string; lat: number; lng: number };

const NOMINATIM_URL =
  process.env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "Mission-app/1.0 (invitation location search)";
const MIN_GAP_MS = 1100;
const CACHE_MAX = 500;

const cache = new Map<string, PlaceRow[]>();
let lastCall = 0;

async function search(
  query: string,
  minLength: number,
  extra: Record<string, string>
): Promise<{ rows: PlaceRow[] } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const q = query.trim().replace(/\s+/g, " ");
  if (q.length < minLength) return { error: `Type at least ${minLength} characters to search.` };
  if (q.length > 200) return { error: "That search is too long." };

  const params = new URLSearchParams({ q, format: "jsonv2", limit: "5", ...extra });
  const key = params.toString().toLowerCase();
  const hit = cache.get(key);
  if (hit) return { rows: hit };

  // Space calls out (best effort, per server instance).
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  let rows: PlaceRow[];
  try {
    const res = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return { error: "Location search is unavailable right now." };
    const body = await res.json();
    rows = Array.isArray(body) ? body : [];
  } catch {
    return { error: "Location search is unavailable right now." };
  }

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, rows);
  return { rows };
}

/** Any place or address, to put a pin on. */
export async function geocodeAddress(
  query: string
): Promise<{ results: GeocodeResult[] } | { error: string }> {
  const found = await search(query, 3, { addressdetails: "0" });
  if ("error" in found) return found;
  return {
    results: found.rows
      .map((r) => ({ label: String(r.display_name ?? ""), lat: Number(r.lat), lng: Number(r.lon) }))
      .filter((r) => r.label && Number.isFinite(r.lat) && Number.isFinite(r.lng)),
  };
}

/** Cities and towns only, named in English like "Anchorage, Alaska". */
export async function findCities(query: string): Promise<{ cities: City[] } | { error: string }> {
  const found = await search(query, 2, { addressdetails: "1", featureType: "city", "accept-language": "en" });
  return "error" in found ? found : { cities: citiesFrom(found.rows) };
}
