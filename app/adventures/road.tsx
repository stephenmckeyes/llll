"use client";

// "What are you getting ready for?" at the top of Adventures, and the easier adventures that
// build up to a bigger one ("Road to ___") inside it.

import { useState } from "react";

import { useGo } from "@/app/_components/loading-bar";
import type { Adventure } from "@/lib/domain/adventures";
import type { Road } from "@/lib/domain/road";
import { TERRAIN } from "@/lib/domain/terrain";

/** Always open, whatever they already have: type it here and the planner takes it from there. */
export function MissionBox() {
  const [going, go] = useGo();
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go(`/mission/new?from=adventures${text.trim() ? `&q=${encodeURIComponent(text.trim())}` : ""}`);
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor="mission-box" className="font-display text-xl font-semibold tracking-tight">
        What are you getting ready for?
      </label>
      <div className="flex gap-2">
        <input
          id="mission-box"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={120}
          enterKeyHint="go"
          placeholder="A marathon, a mountain…"
          className="min-h-12 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={going}
          className="min-h-12 shrink-0 rounded-lg bg-zinc-900 px-5 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {going ? "…" : "Plan it"}
        </button>
      </div>
    </form>
  );
}

export function RoadSection({
  goal,
  road,
  adventures,
  onOpen,
}: {
  goal: Adventure;
  road: Road;
  adventures: Adventure[];
  onOpen: (id: string) => void;
}) {
  const byId = new Map(adventures.map((a) => [a.id, a]));
  const steps = road.steps.flatMap((s) => byId.get(s) ?? []);
  if (goal.doneOn || steps.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs text-zinc-500">Road to {goal.name}</h3>
      <ol className="flex flex-col gap-1.5">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-zinc-200 text-xs font-medium dark:bg-zinc-800" aria-label={`Step ${i + 1}`}>
              {i + 1}
            </span>
            <button type="button" onClick={() => onOpen(s.id)} className="min-w-0 flex-1 text-left underline-offset-2 hover:underline">
              {s.name}
            </button>
          </li>
        ))}
      </ol>
      {road.gaps.length > 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Nothing easier here covers {road.gaps.map((k) => TERRAIN.find((t) => t.key === k)!.name.toLowerCase()).join(", ")}. Practice that
          with someone experienced.
        </p>
      )}
    </section>
  );
}
