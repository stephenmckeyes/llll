// One starred thing on the first Levels page: a skill, an ability, a strength
// area or an exercise.

import { fitness, type Lifts } from "@/lib/domain/abilities";
import type { DistUnit } from "@/lib/domain/cardio";
import { isSkillKey, type LevelResult } from "@/lib/domain/levels";
import { areaFor, areaStanding, formatSet, liftFor, liftStanding, scoreSets } from "@/lib/domain/strength";

import { LevelRow, SkillRow, abilityState } from "./level-row";

export function FavoriteRow({
  levelKey,
  results,
  lifts,
  todayStr,
  unit,
}: {
  levelKey: string;
  results: LevelResult[];
  lifts: Lifts;
  todayStr: string;
  unit: DistUnit;
}) {
  if (isSkillKey(levelKey)) return <SkillRow skillKey={levelKey} results={results} todayStr={todayStr} unit={unit} />;
  const href = `/levels/${levelKey}`;
  const ability = fitness(results, lifts, todayStr).all.find((x) => x.a.key === levelKey);
  if (ability) {
    const { a, s } = ability;
    return (
      <LevelRow
        href={href}
        emoji={a.emoji}
        name={a.name}
        detail={a.covers}
        level={s?.level ?? null}
        state={s ? abilityState(s) : undefined}
      />
    );
  }
  const area = areaFor(levelKey);
  const lift = liftFor(levelKey);
  const scored = scoreSets(lifts.sets, lifts.weights);
  const s = area ? areaStanding(scored, area.key, todayStr) : lift ? liftStanding(scored, lift.key, todayStr) : null;
  const set = s ? formatSet(s.best.set, s.best.lift, unit === "mi" ? "lb" : "kg") : null;
  return (
    <LevelRow
      href={href}
      emoji="🏋️"
      name={(area ?? lift)?.name ?? ""}
      detail={s ? (area ? `${s.best.lift.name}, ${set}` : set!) : "Nothing logged yet"}
      level={s?.level ?? null}
      state={s ? abilityState(s) : undefined}
    />
  );
}
