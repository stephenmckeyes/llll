"use client";

// The first Levels page: what you starred, then Fitness, Sleep and Nutrition.
// Fitness shows endurance and strength, never one merged number: an average
// would hide what needs work.

import { useState } from "react";

import { ABILITIES, fitness, type AbilityKey, type Lifts } from "@/lib/domain/abilities";
import type { HealthData } from "@/app/actions/health";
import { HABITS, lastWeek, mondayOf, onTarget, sleepStatus } from "@/lib/domain/health";
import type { LevelResult } from "@/lib/domain/levels";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { FavoriteRow } from "./favorite-row";
import { Row, rowList } from "./level-row";
import { WeekDots } from "./week-dots";

const ALWAYS_SHOWN = 2;
const HEADLINE: Array<{ key: AbilityKey; name: string }> = [
  { key: "aerobic", name: "Endurance" },
  { key: "strength", name: "Strength" },
];

export function LevelsHome({
  results,
  lifts,
  favorites,
  health,
  todayStr,
}: {
  results: LevelResult[];
  lifts: Lifts;
  favorites: string[];
  health: HealthData;
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const [all, setAll] = useState(false);
  const { all: abilities, weakest } = fitness(results, lifts, todayStr);
  const headline = HEADLINE.map((h) => ({ ...h, s: abilities.find((x) => x.a.key === h.key)!.s }));
  const sleep = sleepStatus(health.logs, lastWeek(todayStr));
  const loggedToday = health.logs.some((l) => l.day === todayStr && l.asleep);
  const food = health.checks[0];
  return (
    <div className="flex flex-col gap-6">
      {favorites.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500">Favorites</h2>
          <ul className={rowList}>
            {(all ? favorites : favorites.slice(0, ALWAYS_SHOWN)).map((key) => (
              <FavoriteRow key={key} levelKey={key} results={results} lifts={lifts} todayStr={todayStr} unit={unit} />
            ))}
          </ul>
          {favorites.length > ALWAYS_SHOWN && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll((v) => !v)}
              className="min-h-11 self-start text-sm text-zinc-500 underline-offset-2 hover:underline"
            >
              {all ? "Show fewer" : `Show ${favorites.length - ALWAYS_SHOWN} more`}
            </button>
          )}
        </section>
      )}
      <ul className={rowList}>
        <Row
          href="/levels/fitness"
          emoji="💪"
          name="Fitness"
          detail={
            weakest
              ? `Most room to grow: ${ABILITIES.find((a) => a.key === weakest)!.name.toLowerCase()}`
              : headline.every((h) => h.s)
                ? "Endurance and strength"
                : headline.some((h) => h.s)
                  ? `Add ${headline.find((h) => !h.s)!.name.toLowerCase()} for the full picture`
                  : "Nothing logged yet"
          }
          extra={
            headline.some((h) => h.s) ? (
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {headline.map(({ key, name, s }) => (
                  <span key={key} className="whitespace-nowrap">
                    {name} <span className="font-semibold tabular-nums">{s?.level ?? "–"}</span>
                  </span>
                ))}
              </span>
            ) : undefined
          }
        />
        <Row
          href="/levels/sleep"
          emoji="😴"
          name="Sleep"
          badge={sleep && !loggedToday ? "Log last night" : undefined}
          detail={
            sleep
              ? sleep.measures.map((m) => `${m.name} ${m.met ? "✓" : "○"}`).join("   ")
              : "Nothing logged this week"
          }
          extra={sleep ? <WeekDots days={sleep.days} /> : undefined}
        />
        <Row
          href="/levels/nutrition"
          emoji="🥦"
          name="Nutrition"
          badge={food && food.week !== mondayOf(todayStr) ? "Weekly check" : undefined}
          detail={food ? `${onTarget(food.answers)} of ${HABITS.length} food habits on target` : "One-minute check, once a week"}
        />
      </ul>
    </div>
  );
}
