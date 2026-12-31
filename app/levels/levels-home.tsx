"use client";

// The first Levels page: what you starred, then Fitness, Sleep, Nutrition and Skills.
// Fitness shows endurance and strength, never one merged number: an average
// would hide what needs work.

import { useState } from "react";

import { ABILITIES, fitness, type AbilityKey, type Lifts } from "@/lib/domain/abilities";
import type { HealthData } from "@/app/actions/health";
import type { PlanResult } from "@/lib/data/foods";
import type { LevelResult } from "@/lib/domain/levels";
import { toRenew, type Certificate } from "@/lib/domain/kit";
import { lastDays } from "@/lib/domain/health";
import { sleepStatus } from "@/lib/domain/sleep";
import { STEP_SKILLS, rangeText, type MySteps } from "@/lib/domain/steps";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { DayDots } from "./day-dots";
import { FavoriteRow } from "./favorite-row";
import { LevelRow, Row, rowList } from "./level-row";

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
  nutrition,
  steps,
  certificates,
  todayStr,
}: {
  results: LevelResult[];
  lifts: Lifts;
  favorites: string[];
  health: HealthData;
  nutrition: PlanResult | null;
  steps: MySteps;
  certificates: Certificate[];
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const [all, setAll] = useState(false);
  const { all: abilities, weakest } = fitness(results, lifts, todayStr);
  const headline = HEADLINE.map((h) => ({ ...h, s: abilities.find((x) => x.a.key === h.key)!.s }));
  const sleep = sleepStatus(health.logs, health.target, todayStr);
  const picked = STEP_SKILLS.filter((s) => steps[s.key]);
  const renew = toRenew(certificates, todayStr).length;
  // Only for someone who fills it in.
  const yesterday = lastDays(todayStr, 2)[0];
  const askFood = health.foodDays.length > 0 && !health.foodDays.some((d) => d.day >= yesterday);
  const loggedToday = health.logs.some((l) => l.day === todayStr && l.asleep);
  return (
    <div className="flex flex-col gap-6">
      {favorites.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Favorites</h2>
          <ul className={rowList}>
            {(all ? favorites : favorites.slice(0, ALWAYS_SHOWN)).map((key) => (
              <FavoriteRow key={key} levelKey={key} results={results} lifts={lifts} steps={steps} todayStr={todayStr} unit={unit} />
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
                  : "Log a run, hike or lift to start"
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
          badge={health.target && !loggedToday ? "Log last night" : undefined}
          detail={
            !health.target
              ? "Set a bedtime and wake time"
              : sleep
                ? `${sleep.onTarget} of ${sleep.nights} night${sleep.nights === 1 ? "" : "s"} on target`
                : "Log last night to start"
          }
          extra={sleep ? <DayDots days={sleep.days} /> : undefined}
        />
        {nutrition ? (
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
          <Row href="/levels/nutrition" emoji="🥦" name="Nutrition" detail="Put in a week of meals to get a level" />
        )}
        <Row
          href="/levels/skills"
          emoji="🎯"
          name="Skills"
          badge={renew ? `${renew} certificate${renew === 1 ? "" : "s"} to renew` : undefined}
          detail={
            picked.length
              ? picked.map((s) => `${s.name}: ${rangeText(s, steps[s.key]!)}`).join(", ")
              : "Skiing, surfing, whitewater, mountain biking, certificates"
          }
        />
      </ul>
    </div>
  );
}
