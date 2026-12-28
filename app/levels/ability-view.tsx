"use client";

// One ability: its level, the way to the next one, and the skills that feed it.
// How to find a missing level is said on the skill's own page.

import { abilityFor, abilityMeaning, abilityStanding, type AbilityKey } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { CoachLink } from "./coach-link";
import { SkillRow, ToNextLevel, abilityState, rowList } from "./level-row";

export function AbilityView({
  abilityKey,
  results,
  todayStr,
}: {
  abilityKey: AbilityKey;
  results: LevelResult[];
  todayStr: string;
}) {
  const unit = useDistanceUnit();
  const ability = abilityFor(abilityKey)!;
  const s = abilityStanding(results, abilityKey, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <span aria-hidden>{ability.emoji}</span> {ability.name}
        </h1>
        <p className="mt-1 text-sm text-zinc-500">{ability.covers}</p>
      </div>
      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={(l) => abilityMeaning(abilityKey, l, unit)}
          train={ability.train}
        />
      )}
      <CoachLink levelKey={abilityKey} />
      {ability.skills.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing measures this yet.</p>
      ) : (
        <ul className={rowList}>
          {ability.skills.map((key) => (
            <SkillRow key={key} skillKey={key} results={results} todayStr={todayStr} unit={unit} from={abilityKey} />
          ))}
        </ul>
      )}
    </div>
  );
}
