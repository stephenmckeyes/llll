"use client";

// The first Levels page, above the bar with its four parts. Nothing to fill in here: levels
// come from what gets logged. What the mission takes, then a few of someone's own (starred
// first, then the last ones they did), short enough to take in at once. The rest is one tap
// away on its own page (user, Dec 31).

import Link from "next/link";

import { VerdictChip } from "@/app/adventures/outlook";
import { PendingLink } from "@/app/_components/pending-link";
import type { Lifts } from "@/lib/domain/abilities";
import { fitnessFrom, outlook, type LevelResult, type Sized } from "@/lib/domain/levels";
import { needsOf } from "@/lib/domain/needs";
import type { MySteps } from "@/lib/domain/steps";
import type { MissionLine } from "@/lib/supabase/missions";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { LevelList } from "./level-list";
import { Row, Track, rowList } from "./level-row";

/** Rows in all, the mission's included. */
const SHOWN = 5;

export function LevelsHome({
  results,
  lifts,
  steps,
  mine,
  mission,
  todayStr,
}: {
  results: LevelResult[];
  lifts: Lifts;
  steps: MySteps;
  /** Every level they have or starred, in order (myLevelKeys). */
  mine: string[];
  mission: { mission: MissionLine; goal: Sized | null } | null;
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const size = mission?.goal ? outlook(mission.goal, fitnessFrom(results, todayStr, steps)) : null;
  const needs = size ? needsOf(size, unit, mission!.goal!.distanceKm && mission!.goal!.distanceKm * 1000) : [];
  const own = mine.filter((key) => !needs.some((n) => n.key === key)).slice(0, Math.max(2, SHOWN - needs.length));

  return (
    <div className="flex flex-col gap-6">
      {needs.length > 0 && mission && (
        <section className="flex flex-col gap-2">
          <h2 className="flex flex-wrap items-center gap-x-2 text-lg font-semibold tracking-tight">
            <Link href={`/mission?id=${mission.mission.id}`} className="underline-offset-4 hover:underline">
              {mission.mission.name}
            </Link>
            {size?.verdict && (
              <span className="text-xs">
                <VerdictChip verdict={size.verdict} />
              </span>
            )}
          </h2>
          <ul className={rowList}>
            {needs.map((n) => (
              <Row
                key={n.key}
                href={`/levels/${n.key}`}
                emoji={n.emoji}
                name={n.name}
                detail={n.mine === null ? `${n.takes}. Yours shows up after your first one.` : n.takes}
                extra={<Track share={n.share} mark={n.mark} />}
                side={
                  n.mine !== null && (
                    <span className={`shrink-0 text-right font-semibold tabular-nums ${/^\d+$/.test(n.mine) ? "font-display text-2xl" : "max-w-28 text-sm"}`}>
                      {n.mine}
                    </span>
                  )
                }
              />
            ))}
          </ul>
        </section>
      )}

      {needs.length === 0 && mine.length === 0 && (
        <div className="flex flex-col items-start gap-4">
          <p className="text-zinc-600 dark:text-zinc-400">
            Nothing to fill in here. Do a run, a hike or a lifting workout on your calendar, and your level shows up by itself
            with what it’s ready for.
          </p>
          {!mission && (
            <PendingLink
              href="/mission/new?from=levels"
              className="inline-flex min-h-12 items-center rounded-lg bg-zinc-900 px-5 text-base font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Pick something to get ready for
            </PendingLink>
          )}
        </div>
      )}

      {own.length > 0 && (
        <section className="flex flex-col gap-2">
          {needs.length > 0 && <h2 className="text-lg font-semibold tracking-tight">Your levels</h2>}
          <LevelList keys={own} results={results} lifts={lifts} steps={steps} todayStr={todayStr} />
        </section>
      )}
      {mine.some((key) => !own.includes(key) && !needs.some((n) => n.key === key)) && (
        <PendingLink href="/levels/all" className="-mt-3 inline-flex min-h-11 items-center self-start text-sm font-medium underline underline-offset-2">
          All your levels
        </PendingLink>
      )}
    </div>
  );
}
