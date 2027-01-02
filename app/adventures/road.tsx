"use client";

// Setting a goal, at the top of Adventures, and the easier adventures that build up to a
// bigger one ("Road to ___") inside it.

import { PendingLink } from "@/app/_components/pending-link";
import type { Adventure } from "@/lib/domain/adventures";
import { countdown } from "@/lib/domain/mission";
import type { Road } from "@/lib/domain/road";
import { TERRAIN } from "@/lib/domain/terrain";
import type { MissionLine } from "@/lib/supabase/missions";

/** Setting a goal, at the top of Adventures. A door, not a box to type in: with a second box
 *  right above the search, the two read as one. */
export function GoalPanel({ mission, todayStr }: { mission: MissionLine | null; todayStr: string }) {
  const when = mission && countdown(mission.targetDate, todayStr);
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl bg-emerald-800 text-white dark:bg-emerald-900">
      <PendingLink
        href={mission ? `/mission?id=${mission.id}` : "/mission/new?from=adventures"}
        className="flex min-h-20 items-center gap-4 px-5 py-4 hover:bg-emerald-900 dark:hover:bg-emerald-800"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="h-8 w-8 shrink-0">
          <path d="M6 21V4" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          <path d="M6 4.5h12l-3 4 3 4H6z" fill="currentColor" />
        </svg>
        <span className="min-w-0 flex-1">
          <span className="font-display line-clamp-2 text-2xl font-semibold leading-tight tracking-tight">
            {mission ? mission.name : "Set a goal"}
          </span>
          <span className="block text-sm text-emerald-50">
            {mission ? (when ? `Your goal, ${when}` : "Your goal") : "Anything you want to do. Get the weeks that lead there."}
          </span>
        </span>
        <span aria-hidden className="text-2xl leading-none">›</span>
      </PendingLink>
      {mission && (
        <PendingLink
          href="/mission/new?from=adventures"
          className="flex min-h-11 items-center border-t border-white/20 px-5 text-sm font-medium hover:bg-emerald-900 dark:hover:bg-emerald-800"
        >
          + Set another goal
        </PendingLink>
      )}
    </section>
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
