"use client";

// What you're getting ready for, at the top of Adventures, and the easier adventures that
// build up to a bigger one ("Road to ___") inside it.

import { PendingLink } from "@/app/_components/pending-link";
import type { Adventure } from "@/lib/domain/adventures";
import { countdown } from "@/lib/domain/mission";
import type { Road } from "@/lib/domain/road";
import { TERRAIN } from "@/lib/domain/terrain";
import type { MissionLine } from "@/lib/supabase/missions";

const card =
  "flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600";

export function MissionCard({ missions, today }: { missions: MissionLine[]; today: string }) {
  if (missions.length === 0)
    return (
      <PendingLink href="/mission/new" className={card}>
        <span className="min-w-0">
          <span className="block text-lg font-semibold">What are you getting ready for?</span>
          <span className="block text-sm text-zinc-600 dark:text-zinc-400">Pick one adventure or goal and get a week that builds up to it.</span>
        </span>
        <span aria-hidden className="text-xl text-zinc-400">›</span>
      </PendingLink>
    );
  return (
    <ul className="flex flex-col gap-2">
      {missions.map((m) => (
        <li key={m.id}>
          <PendingLink href={`/mission?id=${m.id}`} className={card}>
            <span className="min-w-0">
              <span className="block truncate text-lg font-semibold">{m.name}</span>
              <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                Your mission{countdown(m.targetDate, today) ? `, ${countdown(m.targetDate, today)}` : ""}
              </span>
            </span>
            <span aria-hidden className="text-xl text-zinc-400">›</span>
          </PendingLink>
        </li>
      ))}
    </ul>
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
