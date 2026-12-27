// Fitness: the abilities, each opening the skills that feed it.

import { ABILITIES, abilityStanding, weakLink } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";

import { LevelRow, abilityState, rowList } from "./level-row";

export function FitnessView({ results, todayStr }: { results: LevelResult[]; todayStr: string }) {
  const abilities = ABILITIES.map((a) => ({ a, s: abilityStanding(results, a.key, todayStr) }));
  const weakest = weakLink(abilities.map(({ a, s }) => [a.key, s]));
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">
        <span aria-hidden>💪</span> Fitness
      </h1>
      <ul className={rowList}>
        {abilities.map(({ a, s }) => (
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
