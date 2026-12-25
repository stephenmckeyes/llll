"use client";

import { useState, useTransition } from "react";

import { setReviewCadences } from "@/app/actions/reviews";
import { CADENCES, CADENCE_LABEL, type Cadence } from "@/lib/domain/reviews";

const COVERS: Record<Cadence, string> = {
  week: "Monday to Sunday",
  month: "Each calendar month",
  quarter: "January, April, July, October",
  half: "January to June, July to December",
  year: "January to December",
};

export function CadencePicker({ initial }: { initial: Cadence[] }) {
  const [on, setOn] = useState<Cadence[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = (c: Cadence) => {
    const prev = on;
    const next = on.includes(c) ? on.filter((x) => x !== c) : [...on, c];
    setOn(next);
    setError(null);
    start(async () => {
      const r = await setReviewCadences(next).catch(() => ({ error: "Couldn't save that. Try again." }));
      if ("error" in r) {
        setOn(prev);
        setError(r.error);
      }
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {CADENCES.map((c) => (
          <label key={c} className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2">
            <span className="flex flex-col">
              <span className="text-sm font-medium">{CADENCE_LABEL[c]}</span>
              <span className="text-xs text-zinc-500">{COVERS[c]}</span>
            </span>
            <input
              type="checkbox"
              checked={on.includes(c)}
              disabled={pending}
              onChange={() => toggle(c)}
              className="h-5 w-5 accent-zinc-900 dark:accent-zinc-50"
            />
          </label>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
