"use client";

// What switching food plans did: the level of each stretch of days, and the plans next to
// each other. Only there once there's more than one (user, Jan 1).

import type { PlanResult } from "@/lib/data/foods";
import { followedIn, levelFollowed, type FoodDay, type FoodPlan, type Line, type Stretch } from "@/lib/domain/nutrition";

import { Bar } from "./level-row";

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const whole = (n: number, unit = "") => `${Math.round(n).toLocaleString("en-US")}${unit ? ` ${unit}` : ""}`;

export function PlanCompare({
  plans,
  results,
  stretches,
  days,
}: {
  plans: FoodPlan[];
  results: Record<string, PlanResult | null>;
  stretches: Stretch[];
  days: FoodDay[];
}) {
  const rated = plans.flatMap((p) => (results[p.id] ? [{ ...p, r: results[p.id]! }] : []));
  const line = (r: PlanResult, key: string): Line | undefined => [...r.macros, ...r.limits].find((l) => l.key === key);
  const rows: Array<{ name: string; of: (r: PlanResult) => { text: string; ok?: boolean } }> = [
    { name: "Level", of: (r) => ({ text: String(r.level) }) },
    { name: "Calories", of: (r) => ({ text: whole(r.day.kcal), ok: r.energy ? r.energy.score > 0.98 : undefined }) },
    ...["protein", "fiber", "satfat", "sugar", "sodium"].map((key) => ({
      name: line(rated[0]?.r, key)?.name ?? key,
      of: (r: PlanResult) => {
        const l = line(r, key)!;
        return { text: whole(l.yours, l.unit), ok: l.score > 0.98 };
      },
    })),
    { name: "Vitamins and minerals", of: (r) => ({ text: `${r.micros.filter((m) => m.score === 1).length} of ${r.micros.length}` }) },
  ];
  return (
    <>
      {stretches.length > 1 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-medium">Your level over time</h2>
          <ol className="flex flex-col gap-4">
            {stretches.map((s) => {
              const plan = plans.find((p) => p.id === s.planId);
              const r = results[s.planId];
              if (!plan || !r) return null;
              const { followed, marked } = followedIn(days, s.from, s.to);
              const level = levelFollowed(r.level, followed, marked);
              const when = s.to === null ? `Since ${day(s.from)}` : s.from === s.to ? day(s.from) : `${day(s.from)} to ${day(s.to)}`;
              return (
                <li key={s.from} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">{plan.name}</span>
                    <span className="text-lg font-semibold tabular-nums">
                      <span className="sr-only">Level </span>
                      {level}
                    </span>
                  </div>
                  <Bar share={level / 99} color="bg-emerald-600 dark:bg-emerald-500" />
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    {when}
                    {marked > 0 ? `, on plan ${Math.round(followed * 10) / 10} of ${marked} days` : ", no days filled in"}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {rated.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-medium">Side by side</h2>
          <div className="-mx-6 overflow-x-auto px-6">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <td />
                  {rated.map((p) => (
                    <th key={p.id} scope="col" className="min-w-20 max-w-32 truncate pb-2 pl-3 text-right font-medium">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name} className="border-t border-zinc-200 dark:border-zinc-800">
                    <th scope="row" className="py-2.5 text-left font-normal text-zinc-600 dark:text-zinc-400">
                      {row.name}
                    </th>
                    {rated.map((p) => {
                      const { text, ok } = row.of(p.r);
                      return (
                        <td key={p.id} className={`whitespace-nowrap py-2.5 pl-3 text-right tabular-nums ${row.name === "Level" ? "text-lg font-semibold" : ""}`}>
                          {ok && (
                            <span className="mr-1 text-emerald-600 dark:text-emerald-500">
                              <span aria-hidden>✓</span>
                              <span className="sr-only">On target: </span>
                            </span>
                          )}
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-zinc-500">An average day on each, followed in full. ✓ is on target.</p>
        </section>
      )}
    </>
  );
}
