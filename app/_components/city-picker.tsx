"use client";

// The saved city, shared by Adventures, Invitations and Settings: a small button
// that names it, and a search to choose it. Searches run only on Find
// (Nominatim forbids search-as-you-type).

import { useEffect, useState } from "react";

import { setMyCity } from "@/app/actions/city";
import { findCities } from "@/app/actions/geocode";
import { shortCity, type City } from "@/lib/domain/city";

const smallBtn =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

// Before the saved city, this browser could keep an exact spot. Forget it.
const OLD_KEYS = [
  "mission-remember-location",
  "mission-saved-location",
  "mission.invitations.useLocation",
  "mission.invitations.pickedPoint",
];

function useForgetOldSpots() {
  useEffect(() => {
    try {
      for (const k of OLD_KEYS) localStorage.removeItem(k);
    } catch {}
  }, []);
}

export function CityButton({
  city = null,
  label,
  open,
  onToggle,
}: {
  city?: City | null;
  /** Said instead of the city's name. */
  label?: string;
  open: boolean;
  onToggle: () => void;
}) {
  useForgetOldSpots();
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className={`${smallBtn} max-w-36 shrink-0 truncate`}>
      📍 {label ?? (city ? shortCity(city) : "Set your city")}
    </button>
  );
}

/** Looking a city up and saving it, for whatever box it's typed in. */
export function useCitySearch(onChange: (city: City | null) => void) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<City[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<string | null>) {
    setError(null);
    setBusy(true);
    try {
      setError(await work());
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const find = () =>
    run(async () => {
      setResults(null);
      const r = await findCities(query);
      if ("error" in r) return r.error;
      if (r.cities.length === 0) return "No city by that name. Check the spelling, or add the state or country.";
      setResults(r.cities);
      return null;
    });
  const save = (next: City | null) =>
    run(async () => {
      const r = await setMyCity(next);
      if ("error" in r) return r.error;
      setQuery("");
      setResults(null);
      onChange(next);
      return null;
    });
  return {
    query,
    // Typing again puts the old matches away.
    setQuery: (next: string) => {
      setQuery(next);
      setResults(null);
      setError(null);
    },
    results,
    busy,
    error,
    find,
    save,
  };
}

export function CityResults({
  results,
  busy,
  onPick,
}: {
  results: City[];
  busy: boolean;
  onPick: (city: City) => Promise<void>;
}) {
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
      {results.map((r) => (
        <li key={r.name}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onPick(r)}
            className="min-h-11 w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            {r.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function CityPicker({
  city,
  onChange,
  bare = false,
}: {
  city: City | null;
  onChange: (city: City | null) => void;
  /** No box of its own: it's already in one. */
  bare?: boolean;
}) {
  useForgetOldSpots();
  const { query, setQuery, results, busy, error, find, save } = useCitySearch(onChange);

  return (
    <div className={`flex flex-col gap-2 ${bare ? "" : "rounded-md border border-zinc-200 p-3 dark:border-zinc-800"}`}>
      <div className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (query.trim().length >= 2 && !busy) void find();
          }}
          autoComplete="address-level2"
          placeholder={city ? "Search for another city" : "Search for your city"}
          aria-label="City"
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50"
        />
        <button
          type="button"
          onClick={() => void find()}
          disabled={busy || query.trim().length < 2}
          className={`${smallBtn} shrink-0`}
        >
          {busy ? "One moment…" : "Find"}
        </button>
      </div>
      {results && (
        <CityResults results={results} busy={busy} onPick={save} />
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {city && !results && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(null)}
          className="self-start text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          Remove {city.name}
        </button>
      )}
    </div>
  );
}
