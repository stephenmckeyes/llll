"use client";

// What you ran into that day. Any number of hazards, or "No hazards seen";
// nothing picked = not reporting.

import { hazardsFor, toggleHazard, type AdventureCategory, type Hazard } from "@/lib/domain/adventures";

const chip = (on: boolean) =>
  `min-h-9 rounded-full border px-3 py-1.5 text-xs font-medium ${
    on
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;

export function HazardPicker({
  category,
  value,
  onChange,
  note,
  onNote,
}: {
  category: AdventureCategory;
  value: Hazard[] | null;
  onChange: (v: Hazard[] | null) => void;
  note: string;
  onNote: (v: string) => void;
}) {
  const clear = value?.length === 0;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {hazardsFor(category).map((h) => {
          const on = !!value?.includes(h.key);
          return (
            <button
              key={h.key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(toggleHazard(value, h.key))}
              className={chip(on)}
            >
              {h.emoji} {h.name}
            </button>
          );
        })}
        <button type="button" aria-pressed={clear} onClick={() => onChange(clear ? null : [])} className={chip(clear)}>
          ✓ No hazards seen
        </button>
      </div>
      {value && (
        <textarea
          value={note}
          onChange={(e) => onNote(e.target.value)}
          maxLength={1000}
          rows={2}
          aria-label="Where, and what you saw"
          placeholder={
            value.includes("other") ? "What was it, and where?" : "Where, and what you saw (optional)"
          }
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm"
        />
      )}
    </>
  );
}
