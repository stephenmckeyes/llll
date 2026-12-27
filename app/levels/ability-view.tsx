"use client";

// One ability: its level, one thing to do next, and the skills that feed it.

import { abilityFor, abilityMeaning, abilityNext, abilityStanding, type AbilityKey } from "@/lib/domain/abilities";
import { SKILLS, levelMeaning, standing, type LevelResult } from "@/lib/domain/levels";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { BigLevel, LevelRow, abilityState, rowList, skillState } from "./level-row";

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
  const next = abilityNext(ability, s, unit);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{ability.name}</h1>
        <p className="mt-1 text-sm text-zinc-500">{ability.covers}</p>
      </div>
      {s && (
        <BigLevel level={s.level} state={abilityState(s)} meaning={abilityMeaning(abilityKey, s.level, unit)} />
      )}
      {(next || ability.train) && (
        <div className="flex flex-col gap-1 rounded-md border border-zinc-200 p-4 text-sm dark:border-zinc-800">
          {next && (
            <p>
              <span className="font-medium">{s?.state === "measured" ? "Next: " : "To find your level: "}</span>
              {next}
            </p>
          )}
          {ability.train && (
            <p>
              <span className="font-medium">To improve: </span>
              {ability.train}
            </p>
          )}
        </div>
      )}
      {ability.skills.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">No skill measures this yet.</p>
      ) : (
        <ul className={rowList}>
          {ability.skills.map((key) => {
            const skill = SKILLS.find((x) => x.key === key)!;
            const st = standing(results, key, todayStr);
            return (
              <LevelRow
                key={key}
                href={`/levels/${key}?from=${abilityKey}`}
                name={skill.name}
                detail={st ? levelMeaning(key, Math.max(1, st.level), unit) : skill.covers}
                level={st?.level ?? null}
                state={st ? skillState(st) : undefined}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
