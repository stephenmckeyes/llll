"use client";

// The first Levels page. Nothing to fill in here: levels come from what gets logged.
// On top what the mission takes, then only what someone has or starred, and everything
// else behind one button (user, Dec 31: "simplify things down so that the feature gets used").

import Link from "next/link";
import { useState } from "react";

import { VerdictChip } from "@/app/adventures/outlook";
import { PendingLink } from "@/app/_components/pending-link";
import { fitness, type Lifts } from "@/lib/domain/abilities";
import type { HealthData } from "@/app/actions/health";
import type { PlanResult } from "@/lib/data/foods";
import { SKILLS, fitnessFrom, outlook, standing, type LevelResult, type Sized } from "@/lib/domain/levels";
import { toRenew, type Certificate } from "@/lib/domain/kit";
import { lastDays } from "@/lib/domain/health";
import { needsOf } from "@/lib/domain/needs";
import { sleepStatus } from "@/lib/domain/sleep";
import { STEP_SKILLS, type MySteps } from "@/lib/domain/steps";
import type { MissionLine } from "@/lib/supabase/missions";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { DayDots } from "./day-dots";
import { FavoriteRow } from "./favorite-row";
import { LevelRow, Row, Track, rowList } from "./level-row";

const SHOWN = 4;

export function LevelsHome({
  results,
  lifts,
  favorites,
  health,
  nutrition,
  workout,
  steps,
  certificates,
  mission,
  todayStr,
}: {
  results: LevelResult[];
  lifts: Lifts;
  favorites: string[];
  health: HealthData;
  nutrition: PlanResult | null;
  /** The workout plan's level, or null without a plan. */
  workout: number | null;
  steps: MySteps;
  certificates: Certificate[];
  mission: { mission: MissionLine; goal: Sized | null } | null;
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(false);

  const size = mission?.goal ? outlook(mission.goal, fitnessFrom(results, todayStr, steps)) : null;
  const needs = size ? needsOf(size, unit, mission!.goal!.distanceKm && mission!.goal!.distanceKm * 1000) : [];

  // What's starred, then what there's a level for.
  const strong = fitness(results, lifts, todayStr).all.some((x) => x.a.key === "strength" && x.s);
  const mine = [
    ...new Set([
      ...favorites,
      ...SKILLS.filter((s) => standing(results, s.key, todayStr)).map((s) => s.key),
      ...(strong ? ["strength"] : []),
      ...STEP_SKILLS.filter((s) => steps[s.key]).map((s) => s.key),
    ]),
  ].filter((key) => !needs.some((n) => n.key === key));

  const sleep = sleepStatus(health.logs, health.target, todayStr);
  const loggedToday = health.logs.some((l) => l.day === todayStr && l.asleep);
  const renew = toRenew(certificates, todayStr).length;
  // Only for someone who fills it in.
  const yesterday = lastDays(todayStr, 2)[0];
  const askFood = health.foodDays.length > 0 && !health.foodDays.some((d) => d.day >= yesterday);

  const sleepRow = (
    <Row
      href="/levels/sleep"
      emoji="😴"
      name="Sleep"
      badge={sleep && !loggedToday ? "Log last night" : undefined}
      detail={
        !health.target
          ? "Set a bedtime and see how often you keep it"
          : sleep
            ? `${sleep.onTarget} of ${sleep.nights} night${sleep.nights === 1 ? "" : "s"} on target`
            : "Log last night to start"
      }
      extra={sleep ? <DayDots days={sleep.days} /> : undefined}
    />
  );
  const nutritionRow = nutrition ? (
    <LevelRow
      href="/levels/nutrition"
      emoji="🥦"
      name="Nutrition"
      badge={askFood ? "How did you eat?" : undefined}
      detail={
        nutrition.fixes[0]
          ? `${nutrition.fixes[0].move === "less" ? "Less" : "More"} ${nutrition.fixes[0].name.charAt(0).toLowerCase()}${nutrition.fixes[0].name.slice(1)} would raise it most`
          : "Your food plan covers it all"
      }
      level={nutrition.now}
    />
  ) : (
    <Row href="/levels/nutrition" emoji="🥦" name="Nutrition" detail="How well your usual week of food covers you" />
  );
  const workoutRow =
    workout === null ? (
      <Row href="/levels/workout" emoji="🗓️" name="Workout plan" detail="Your week of training, on your calendar" />
    ) : (
      <LevelRow href="/levels/workout" emoji="🗓️" name="Workout plan" detail="How good your week is for you" level={workout} />
    );
  const skillsRow = (
    <Row
      href="/levels/skills"
      emoji="🎯"
      name="Skills and certificates"
      badge={renew ? `${renew} to renew` : undefined}
      detail="Skiing, surfing, whitewater, mountain biking"
    />
  );

  const nothing = needs.length === 0 && mine.length === 0;
  return (
    <div className="flex flex-col gap-8">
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

      {nothing && (
        <div className="flex flex-col items-start gap-4">
          <p className="text-zinc-600 dark:text-zinc-400">
            Nothing to fill in here. Do a run, a hike or a lifting workout on your calendar, and your level shows up by itself
            with what it’s ready for.
          </p>
          {!mission && (
            <PendingLink
              href="/mission/new"
              className="inline-flex min-h-12 items-center rounded-lg bg-zinc-900 px-5 text-base font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Pick something to get ready for
            </PendingLink>
          )}
        </div>
      )}

      {mine.length > 0 && (
        <section className="flex flex-col gap-2">
          {needs.length > 0 && <h2 className="text-lg font-semibold tracking-tight">Your levels</h2>}
          <ul className={rowList}>
            {(all ? mine : mine.slice(0, SHOWN)).map((key) => (
              <FavoriteRow key={key} levelKey={key} results={results} lifts={lifts} steps={steps} todayStr={todayStr} unit={unit} />
            ))}
          </ul>
          {mine.length > SHOWN && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll((v) => !v)}
              className="min-h-11 self-start text-sm text-zinc-500 underline-offset-2 hover:underline"
            >
              {all ? "Show fewer" : `Show ${mine.length - SHOWN} more`}
            </button>
          )}
        </section>
      )}

      {(health.target || nutrition || workout !== null || renew > 0) && (
        <ul className={rowList}>
          {health.target && sleepRow}
          {nutrition && nutritionRow}
          {workout !== null && workoutRow}
          {renew > 0 && skillsRow}
        </ul>
      )}

      {/* Never needed, always there. */}
      <div className="flex flex-col gap-3">
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-md border border-zinc-300 bg-white px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
        >
          {more ? "Less" : "More"}
        </button>
        {more && (
          <ul className={rowList}>
            <Row href="/levels/fitness" emoji="💪" name="Fitness" detail="Endurance, strength and the rest, one by one" />
            {!health.target && sleepRow}
            {!nutrition && nutritionRow}
            {workout === null && workoutRow}
            {renew === 0 && skillsRow}
          </ul>
        )}
      </div>
    </div>
  );
}
