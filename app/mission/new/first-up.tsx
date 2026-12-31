"use client";

// Right after the week is on the calendar: when and where the first one happens. Both are
// optional, and saved the way Plan saves them (user, Dec 31).

import { useState, useTransition } from "react";

import type { FirstUp } from "@/app/actions/missions";
import { planDay } from "@/app/actions/plan";

import { field, primary } from "./styles";

export function WhenAndWhere({ first, today, onDone }: { first: FirstUp[]; today: string; onDone: () => void }) {
  const [times, setTimes] = useState<Record<string, string>>({});
  const [places, setPlaces] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { date } = first[0];
  const day = date === today ? "today" : `on ${new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" })}`;
  const said = first.some((f) => times[f.id] || places[f.id]?.trim());

  function save() {
    setError(null);
    start(async () => {
      const items = first
        .filter((f) => times[f.id] || places[f.id]?.trim())
        .map((f) => ({ id: f.id, start: times[f.id] || null, end: null, ...(places[f.id]?.trim() ? { place: places[f.id].trim() } : {}) }));
      const r = await planDay({ day: date, items }).catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      if ("error" in r) setError(r.error);
      else onDone();
    });
  }

  return (
    <>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">When and where will you start?</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {first.length > 1 ? "Your first ones are" : "Your first one is"} {day}.
        </p>
      </div>
      <ul className="flex flex-col gap-5">
        {first.map((f) => (
          <li key={f.id} className="flex flex-col gap-2">
            <span className="font-medium">{f.name}</span>
            <span className="flex gap-2">
              <input
                type="time"
                value={times[f.id] ?? ""}
                onChange={(e) => setTimes((t) => ({ ...t, [f.id]: e.target.value }))}
                aria-label={`Time for ${f.name}`}
                className={`${field} max-w-36`}
              />
              <input
                type="text"
                value={places[f.id] ?? ""}
                onChange={(e) => setPlaces((p) => ({ ...p, [f.id]: e.target.value }))}
                maxLength={120}
                placeholder="Where"
                aria-label={`Place for ${f.name}`}
                className={`${field} min-w-0 flex-1`}
              />
            </span>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <button type="button" disabled={pending || !said} onClick={save} className={primary}>
        {pending ? "Saving…" : "Save"}
      </button>
      <button type="button" disabled={pending} onClick={onDone} className="min-h-11 self-center px-4 py-3 text-sm font-medium underline underline-offset-2">
        Skip
      </button>
    </>
  );
}
