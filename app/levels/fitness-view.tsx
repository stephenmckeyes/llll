// Fitness: every ability in one list. No merged number: one can't make up for
// another, and an average would hide it.

import { fitness, type Lifts } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";

import { LevelRow, abilityState, rowList } from "./level-row";

export function FitnessView({
  results,
  lifts,
  workout,
  todayStr,
}: {
  results: LevelResult[];
  lifts: Lifts;
  /** The workout plan's level, or null without a plan. */
  workout: number | null;
  todayStr: string;
}) {
  const { all, weakest } = fitness(results, lifts, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">
        <span aria-hidden>💪</span> Fitness
      </h1>
      <ul className={rowList}>
        <LevelRow
          href="/levels/workout"
          emoji="🗓️"
          name="Workout plan"
          detail={workout === null ? "Put in your week and see how good it is for you" : "How good your week is for your health"}
          level={workout}
        />
      </ul>
      <ul className={rowList}>
        {all.map(({ a, s }) => (
          <LevelRow
            key={a.key}
            href={`/levels/${a.key}`}
            emoji={a.emoji}
            name={a.name}
            detail={a.covers}
            level={s?.level ?? null}
            state={s ? abilityState(s) : undefined}
            badge={a.key === weakest ? "Most room to grow" : undefined}
          />
        ))}
      </ul>
    </div>
  );
}
