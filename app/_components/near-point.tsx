"use client";

// ---------------------------------------------------------------------------
// Shared "near a point" location pieces (Invitations, Adventures):
//   - getBrowserCoords: ONE device reading when the user taps for it — never
//     watched / re-read in the background (location is always a stamp).
//   - NearPointPicker: search a place (on demand — Nominatim forbids search-
//     as-you-type), tap the map, or take one device reading.
//   - RememberLocationPrompt: asked on the first stamp — keep using it on
//     this device (lib/ui/saved-location-client)?
// ---------------------------------------------------------------------------

import { useState } from "react";

import { geocodeAddress, type GeocodeResult } from "@/app/actions/geocode";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import type { LocationSource, SavedLocation } from "@/lib/ui/saved-location-client";

type Coords = { lat: number; lng: number };

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";
const smallBtn =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";

export function getBrowserCoords(): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Location isn't available in this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? "Location permission was denied."
              : "Couldn't get your location."
          )
        ),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  });
}


// Asked once, on the viewer's first location stamp: keep using it next time?
export function RememberLocationPrompt({
  point,
  purpose,
  onAnswer,
}: {
  point: SavedLocation;
  /** What it's used for, in the prompt: "find {purpose} near you". */
  purpose: string;
  onAnswer: (remember: boolean) => void;
}) {
  useBodyScrollLock();
  const where = point.label
    ? point.label.split(",").slice(0, 2).join(",")
    : point.source === "device"
      ? "your current location"
      : "this spot";
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="remember-location-title"
    >
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-lg bg-white p-5 shadow-xl dark:bg-zinc-900">
        <h2 id="remember-location-title" className="text-lg font-semibold">
          Remember this location?
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Mission can keep using {where} to find {purpose} near you next time, until you
          change it. It&rsquo;s saved on this device only, and Mission never tracks your
          location in the background — it only uses spots you choose to share.
        </p>
        <p className="text-xs text-zinc-500">You can change this anytime in Settings → Location.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => onAnswer(false)} className={smallBtn}>
            Just this time
          </button>
          <button type="button" onClick={() => onAnswer(true)} className={primaryBtn}>
            Remember it
          </button>
        </div>
      </div>
    </div>
  );
}

export function NearPointPicker({
  initial,
  initialLabel,
  radiusKm,
  applyLabel,
  onApply,
  onCancel,
}: {
  initial: Coords | null;
  initialLabel: string | null;
  radiusKm: number | null;
  applyLabel: string;
  onApply: (c: Coords, label: string | null, source: LocationSource) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Coords | null>(initial);
  const [label, setLabel] = useState<string | null>(initialLabel);
  const [source, setSource] = useState<LocationSource>("map");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function find() {
    setError(null);
    setResults(null);
    setSearching(true);
    try {
      const res = await geocodeAddress(query);
      if ("error" in res) setError(res.error);
      else if (res.results.length === 0) setError("No matches — try adding a city or street.");
      else if (res.results.length === 1) pick(res.results[0]);
      else setResults(res.results);
    } finally {
      setSearching(false);
    }
  }
  function pick(r: GeocodeResult) {
    setDraft({ lat: r.lat, lng: r.lng });
    setLabel(r.label.slice(0, 200));
    setSource("map");
    setResults(null);
  }
  async function locateDevice() {
    setError(null);
    setLocating(true);
    try {
      setDraft(await getBrowserCoords());
      setLabel(null);
      setSource("device");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (query.trim().length >= 3) void find();
            }
          }}
          placeholder="Search a place, or tap the map"
          className={inputCls}
          aria-label="Search a place"
        />
        <button
          type="button"
          onClick={() => void find()}
          disabled={searching || query.trim().length < 3}
          className={`${smallBtn} mt-1 shrink-0 self-start`}
        >
          {searching ? "Finding…" : "Find"}
        </button>
      </div>
      {results && (
        <ul className="flex flex-col overflow-hidden rounded-md border border-zinc-200 text-xs dark:border-zinc-800">
          {results.map((r, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => pick(r)}
                className="w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <LocationMapLazy
        point={draft}
        radiusKm={radiusKm}
        onPick={(p) => {
          setDraft(p);
          setLabel(null);
          setSource("map");
        }}
      />
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => draft && onApply(draft, label, source)}
          disabled={!draft}
          className={primaryBtn}
        >
          {applyLabel}
        </button>
        <button
          type="button"
          onClick={() => void locateDevice()}
          disabled={locating}
          className={smallBtn}
        >
          {locating ? "Locating…" : "📍 My location"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="ml-auto text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
