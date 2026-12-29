// One starred thing on the first Levels page: a sport, an ability, a strength
// area, an exercise or a skill with steps.

import { fitness, type Lifts } from "@/lib/domain/abilities";
import type { DistUnit } from "@/lib/domain/cardio";
import { isSkillKey, type LevelResult } from "@/lib/domain/levels";
import { STEP_COUNT, stepRange, stepSkillFor, type MySteps } from "@/lib/domain/steps";
import { areaFor, areaStanding, formatSet, liftFor, liftStanding, scoreSets } from "@/lib/domain/strength";

import { Bar, LevelRow, PLAIN_BAR, Row, SkillRow, abilityState } from "./level-row";

export function FavoriteRow({
  levelKey,
  results,
  lifts,
  steps,
  todayStr,
  unit,
}: {
  levelKey: string;
  results: LevelResult[];
  lifts: Lifts;
  steps: MySteps;
  todayStr: string;
  unit: DistUnit;
}) {
  if (isSkillKey(levelKey)) return <SkillRow skillKey={levelKey} results={results} todayStr={todayStr} unit={unit} />;
  const href = `/levels/${levelKey}`;
  const step = stepSkillFor(levelKey);
  if (step) {
    const mine = steps[step.key];
    return (
      <Row
        href={href}
        emoji={step.emoji}
        name={step.name}
        detail={stepRange(step, mine ?? 1, mine ?? STEP_COUNT)}
        extra={mine ? <Bar share={mine / STEP_COUNT} color={PLAIN_BAR} /> : undefined}
      />
    );
  }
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
