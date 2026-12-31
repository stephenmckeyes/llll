"use client";

// Rows of on/off switches. Each tap saves on its own and flips back if the save fails.

import { useState, useTransition } from "react";

export type SwitchRow = { id: string; title: string; hint: string };

/** The knob itself. The button around it carries role="switch". */
function SwitchMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
        on ? "justify-end bg-emerald-700 dark:bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
      }`}
    >
      <span className="h-5 w-5 rounded-full bg-white dark:bg-zinc-950" />
    </span>
  );
}

export function SwitchList({
  rows,
  initialOn,
  save,
  onChange,
  allLabel,
}: {
  rows: readonly SwitchRow[];
  initialOn: readonly string[];
  /** Gets every row that's on after the tap. */
  save: (on: string[]) => Promise<{ error: string } | { ok: true }>;
  /** Told what's on, right away and again if saving fails. */
  onChange?: (on: readonly string[]) => void;
  /** Adds one button that turns everything on or off. */
  allLabel?: string;
}) {
  const [on, setOn] = useState<readonly string[]>(initialOn);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const allOn = on.length === rows.length;

  function change(next: string[]) {
    const prev = on;
    setOn(next);
    onChange?.(next);
    setError(null);
    startTransition(async () => {
      const res = await save(next);
      if ("error" in res) {
        setOn(prev);
        onChange?.(prev);
        setError(res.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {rows.map((r) => {
          const checked = on.includes(r.id);
          return (
            <li key={r.id}>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                disabled={pending}
                onClick={() => change(checked ? on.filter((x) => x !== r.id) : [...on, r.id])}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{r.title}</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">{r.hint}</span>
                </span>
                <SwitchMark on={checked} />
              </button>
            </li>
          );
        })}
      </ul>
      {allLabel && (
        <button
          type="button"
          disabled={pending}
          onClick={() => change(allOn ? [] : rows.map((r) => r.id))}
          className="min-h-11 self-start rounded-md border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          {allOn ? "Turn all off" : allLabel}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
