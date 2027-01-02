"use client";

// One ability: its level, the way to the next one, and the skills that feed it.
// How to find a missing level is said on the skill's own page.

import { abilityFor, abilityMeaning, abilityStanding, type AbilityKey } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { LevelTitle } from "./coach-link";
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
      <LevelTitle levelKey={abilityKey} emoji={ability.emoji} name={ability.name}>
        {ability.covers}
      </LevelTitle>
      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={(l) => abilityMeaning(abilityKey, l, unit)}
          train={ability.train}
        />
      )}
      {ability.train === null && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing measures this yet, but these build it.</p>
      )}
      <ul className={rowList}>
        {ability.skills.map((key) => (
          <SkillRow key={key} skillKey={key} results={results} todayStr={todayStr} unit={unit} from={abilityKey} />
        ))}
      </ul>
    </div>
  );
}
