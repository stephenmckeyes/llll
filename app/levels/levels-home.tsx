"use client";

// The first Levels page: starred skills, then Fitness, Sleep and Nutrition.
// Fitness opens the abilities; it has no single number, because an average
// would hide what needs work.

import { useState } from "react";

import { ABILITIES, abilityStanding, weakLink } from "@/lib/domain/abilities";
import type { HealthData } from "@/app/actions/health";
import { HABITS, lastWeek, mondayOf, onTarget, sleepStatus } from "@/lib/domain/health";
import type { LevelResult, SkillKey } from "@/lib/domain/levels";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { Row, SkillRow, rowList } from "./level-row";
import { WeekDots } from "./week-dots";

const ALWAYS_SHOWN = 2;

export function LevelsHome({
  results,
  favorites,
  health,
  todayStr,
}: {
  results: LevelResult[];
  favorites: SkillKey[];
  health: HealthData;
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const [all, setAll] = useState(false);
  const abilities = ABILITIES.map((a) => ({ a, s: abilityStanding(results, a.key, todayStr) }));
  const known = abilities.filter(({ s }) => s);
  const sleep = sleepStatus(health.logs, lastWeek(todayStr));
  const loggedToday = health.logs.some((l) => l.day === todayStr && l.asleep);
  const food = health.checks[0];
  const weakest = weakLink(abilities.map(({ a, s }) => [a.key, s]));
  return (
    <div className="flex flex-col gap-6">
      {favorites.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500">Favorites</h2>
          <ul className={rowList}>
            {(all ? favorites : favorites.slice(0, ALWAYS_SHOWN)).map((key) => (
              <SkillRow key={key} skillKey={key} results={results} todayStr={todayStr} unit={unit} />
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
              : known.length > 0
                ? `${known.length} of ${ABILITIES.length} abilities have a level`
                : "Nothing logged yet"
          }
          extra={
            known.length > 0 ? (
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {known.map(({ a, s }) => (
                  <span key={a.key} className="whitespace-nowrap">
                    <span aria-hidden>{a.emoji}</span>
                    <span className="sr-only">{a.name}</span>{" "}
                    <span className="font-semibold tabular-nums">{s!.level}</span>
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
