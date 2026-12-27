"use client";

// "Road to ___": easier adventures that build up to a big one, with progress.
// A started road keeps the steps it had when you started it.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { dropRoad, startRoad, type AdventureRoad } from "@/app/actions/terrain";
import type { Adventure } from "@/lib/domain/adventures";
import type { Road } from "@/lib/domain/road";
import { TERRAIN } from "@/lib/domain/terrain";

const smallBtn =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

/** The roads you're on, at the top of the tab. */
export function MyRoads({
  roads,
  adventures,
  onOpen,
}: {
  roads: AdventureRoad[];
  adventures: Adventure[];
  onOpen: (id: string) => void;
}) {
  const byId = new Map(adventures.map((a) => [a.id, a]));
  const live = roads.flatMap((r) => {
    const goal = byId.get(r.adventureId);
    if (!goal || goal.doneOn) return [];
    const steps = r.steps.flatMap((s) => byId.get(s) ?? []);
    return [{ goal, steps, done: steps.filter((s) => s.doneOn).length, next: steps.find((s) => !s.doneOn) ?? goal }];
  });
  if (live.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {live.map(({ goal, steps, done, next }) => (
        <li key={goal.id} className="rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => onOpen(goal.id)}
            className="flex w-full items-baseline justify-between gap-2 text-left"
          >
            <span className="min-w-0 font-semibold">Road to {goal.name}</span>
            <span className="shrink-0 text-sm text-zinc-500">
              {done} of {steps.length + 1}
            </span>
          </button>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div className="h-full bg-emerald-500" style={{ width: `${(done / (steps.length + 1)) * 100}%` }} />
          </div>
          <button
            type="button"
            onClick={() => onOpen(next.id)}
            className="mt-2 text-left text-sm underline-offset-2 hover:underline"
          >
            Next: <span className="font-medium">{next.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function RoadSection({
  goal,
  suggested,
  started,
  adventures,
  onOpen,
}: {
  goal: Adventure;
  suggested: Road;
  started: AdventureRoad | null;
  adventures: Adventure[];
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const byId = new Map(adventures.map((a) => [a.id, a]));
  const steps = (started?.steps ?? suggested.steps).flatMap((s) => byId.get(s) ?? []);
  if (goal.doneOn || (steps.length === 0 && !started)) return null;

  function run(fn: () => Promise<{ ok: true } | { error: string }>) {
    setError(null);
    start(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      else router.refresh();
    });
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs uppercase tracking-wide text-zinc-500">Road to {goal.name}</h3>
      <ol className="flex flex-col gap-1.5">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <span
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-medium ${
                s.doneOn ? "bg-emerald-600 text-white" : "bg-zinc-200 dark:bg-zinc-800"
              }`}
              aria-label={s.doneOn ? "Done" : `Step ${i + 1}`}
            >
              {s.doneOn ? "✓" : i + 1}
            </span>
            <button
              type="button"
              onClick={() => onOpen(s.id)}
              className="min-w-0 flex-1 text-left underline-offset-2 hover:underline"
            >
              {s.name}
            </button>
          </li>
        ))}
      </ol>
      {!started && suggested.gaps.length > 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Nothing easier here covers{" "}
          {suggested.gaps.map((k) => TERRAIN.find((t) => t.key === k)!.name.toLowerCase()).join(", ")}. Practice that
          with someone experienced.
        </p>
      )}
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => (started ? dropRoad(goal.id) : startRoad(goal.id, steps.map((s) => s.id))))}
        className={`${smallBtn} self-start`}
      >
        {started ? "Leave this road" : "Start this road"}
      </button>
    </section>
  );
}
