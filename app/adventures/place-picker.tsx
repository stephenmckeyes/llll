"use client";

// Where to look, in one box: a city (saved as theirs, nearest first) or a state
// or country from the list. States narrow down as you type; cities are only
// looked up when asked, because Nominatim forbids search-as-you-type.

import { useState } from "react";

import { CityResults, useCitySearch } from "@/app/_components/city-picker";
import { isState } from "@/lib/domain/adventures";
import { areasMatching, shortCity, type City } from "@/lib/domain/city";

const row = "flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900";

export function PlacePicker({
  city,
  area,
  areas,
  onCity,
  onArea,
}: {
  city: City | null;
  /** The state or country chosen, "" for none. */
  area: string;
  areas: string[];
  onCity: (city: City | null) => void;
  onArea: (area: string) => void;
}) {
  const { query, setQuery, results, busy, error, find, save } = useCitySearch(onCity);
  const typed = query.trim();
  const matches = areasMatching(areas, typed);
  const groups = [
    { name: "United States", list: matches.filter(isState) },
    { name: "Other places", list: matches.filter((a) => !isState(a)) },
  ].filter((g) => g.list.length > 0);

  function enter() {
    const exact = matches.find((a) => a.toLowerCase() === typed.toLowerCase());
    if (exact) onArea(exact);
    else if (typed.length >= 2 && !busy) void find();
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          enter();
        }}
        autoComplete="off"
        placeholder="City, state or country"
        aria-label="City, state or country"
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 shadow-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50"
      />
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {results ? (
        <>
          {city && <p className="text-zinc-600 dark:text-zinc-400">This replaces {shortCity(city)} as your city.</p>}
          <CityResults results={results} busy={busy} onPick={save} />
        </>
      ) : (
        <div className="max-h-72 overflow-y-auto">
          {!typed && (
            <button type="button" onClick={() => onArea("")} aria-pressed={!area} className={`${row} font-medium`}>
              {city ? `Near ${shortCity(city)}` : "Everywhere"}
              {!area && <span aria-hidden>✓</span>}
            </button>
          )}
          {groups.map((g) => (
            <section key={g.name} aria-label={g.name}>
              <h3 className="px-3 pt-3 pb-1 text-xs text-zinc-500">{g.name}</h3>
              {g.list.map((a) => (
                <button key={a} type="button" onClick={() => onArea(a)} aria-pressed={area === a} className={row}>
                  {a}
                  {area === a && <span aria-hidden>✓</span>}
                </button>
              ))}
            </section>
          ))}
          {typed.length >= 2 && (
            <button type="button" disabled={busy} onClick={() => void find()} className={`${row} font-medium`}>
              {busy ? "Looking…" : `Find a city called “${typed}”`}
            </button>
          )}
        </div>
      )}
      {city && !results && !typed && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(null)}
          className="self-start px-3 py-1 text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          Remove {city.name}
        </button>
      )}
    </div>
  );
}
