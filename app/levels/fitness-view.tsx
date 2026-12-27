// Fitness: endurance and strength side by side, then the other abilities. No
// merged number: one can't make up for the other, and an average would hide it.

import { PendingLink } from "@/app/_components/pending-link";
import { fitness, type AbilityKey, type Lifts } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";

import { LevelRow, abilityState, rowList } from "./level-row";

export const HEADLINE: Array<{ key: AbilityKey; name: string }> = [
  { key: "aerobic", name: "Endurance" },
  { key: "strength", name: "Strength" },
];

export function FitnessView({ results, lifts, todayStr }: { results: LevelResult[]; lifts: Lifts; todayStr: string }) {
  const { all, weakest } = fitness(results, lifts, todayStr);
  const room = "Most room to grow";
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">
        <span aria-hidden>💪</span> Fitness
      </h1>
      <ul className="grid grid-cols-2 gap-3">
        {HEADLINE.map(({ key, name }) => {
          const { a, s } = all.find((x) => x.a.key === key)!;
          return (
            <li key={key}>
              <PendingLink
                href={`/levels/${key}`}
                className="flex h-full flex-col gap-1 rounded-md border border-zinc-200 p-4 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
              >
                <span className="text-sm font-medium">
                  <span aria-hidden>{a.emoji}</span> {name}
                </span>
                <span className="text-4xl font-semibold tabular-nums">{s?.level ?? "–"}</span>
                <span className="text-xs text-zinc-500">{s ? abilityState(s) : "Find your level ›"}</span>
                {key === weakest && (
                  <span className="mt-1 self-start rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    {room}
                  </span>
                )}
              </PendingLink>
            </li>
          );
        })}
      </ul>
      <ul className={rowList}>
        {all
          .filter(({ a }) => !HEADLINE.some((h) => h.key === a.key))
          .map(({ a, s }) => (
            <LevelRow
              key={a.key}
              href={`/levels/${a.key}`}
              emoji={a.emoji}
              name={a.name}
              detail={a.covers}
              level={s?.level ?? null}
              state={s ? abilityState(s) : undefined}
              badge={a.key === weakest ? room : undefined}
            />
          ))}
      </ul>
    </div>
  );
}
