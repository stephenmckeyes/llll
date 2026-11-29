"use server";

// ---------------------------------------------------------------------------
// Address search (geocoding) for invitation locations, via OpenStreetMap's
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

import { createClient } from "@/lib/supabase/server";

export type GeocodeResult = { label: string; lat: number; lng: number };

const NOMINATIM_URL =
  process.env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "Mission-app/1.0 (invitation location search)";
const MIN_GAP_MS = 1100;
const CACHE_MAX = 500;

const cache = new Map<string, GeocodeResult[]>();
let lastCall = 0;

export async function geocodeAddress(
  query: string
): Promise<{ results: GeocodeResult[] } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const q = query.trim().replace(/\s+/g, " ");
  if (q.length < 3) return { error: "Type at least 3 characters to search." };
  if (q.length > 200) return { error: "That search is too long." };

  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return { results: hit };

  // Space calls out (best effort, per server instance).
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  const url = `${NOMINATIM_URL}?${new URLSearchParams({
    q,
    format: "jsonv2",
    limit: "5",
    addressdetails: "0",
  })}`;
  let rows: Array<{ display_name?: string; lat?: string; lon?: string }>;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return { error: "Location search is unavailable right now." };
    rows = await res.json();
  } catch {
    return { error: "Location search is unavailable right now." };
  }

  const results: GeocodeResult[] = (Array.isArray(rows) ? rows : [])
    .map((r) => ({
      label: String(r.display_name ?? ""),
      lat: Number(r.lat),
      lng: Number(r.lon),
    }))
    .filter((r) => r.label && Number.isFinite(r.lat) && Number.isFinite(r.lng));

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, results);
  return { results };
}
