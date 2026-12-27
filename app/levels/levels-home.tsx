"use client";

// The first Levels page: starred skills, then the abilities everything else
// sits under. Skills are reached by tapping through an ability.

import { useState } from "react";

import { ABILITIES, abilityStanding, weakLink } from "@/lib/domain/abilities";
import { SKILLS, levelMeaning, standing, type LevelResult, type SkillKey } from "@/lib/domain/levels";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { LevelRow, abilityState, rowList, skillState } from "./level-row";

const ALWAYS_SHOWN = 2;

export function LevelsHome({
  results,
  favorites,
  todayStr,
}: {
  results: LevelResult[];
  favorites: SkillKey[];
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const [all, setAll] = useState(false);
  const abilities = ABILITIES.map((a) => ({ a, s: abilityStanding(results, a.key, todayStr) }));
  const weakest = weakLink(abilities.map(({ a, s }) => [a.key, s]));
  return (
    <div className="flex flex-col gap-6">
      {favorites.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-zinc-500">Favorites</h2>
          <ul className={rowList}>
            {(all ? favorites : favorites.slice(0, ALWAYS_SHOWN)).map((key) => {
              const skill = SKILLS.find((s) => s.key === key)!;
              const s = standing(results, key, todayStr);
              return (
                <LevelRow
                  key={key}
                  href={`/levels/${key}`}
                  name={skill.name}
                  detail={s ? levelMeaning(key, Math.max(1, s.level), unit) : skill.covers}
                  level={s?.level ?? null}
                  state={s ? skillState(s) : undefined}
                />
              );
            })}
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
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-zinc-500">Fitness</h2>
        <ul className={rowList}>
          {abilities.map(({ a, s }) => (
            <LevelRow
              key={a.key}
              href={`/levels/${a.key}`}
              name={a.name}
              detail={a.covers}
              level={s?.level ?? null}
              state={s ? abilityState(s) : undefined}
              badge={a.key === weakest ? "Most room to grow" : undefined}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}
