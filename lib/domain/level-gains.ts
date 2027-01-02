// ---------------------------------------------------------------------------
// What went up during a stretch of days, for the review: every level with a number, as it
// was the day before and as it was at the end. Only what went up; nothing says it fell.
// Pure + tested.
// ---------------------------------------------------------------------------

import { fitness, type Lifts } from "./abilities";
import { SKILLS, levelsFrom, type LevelResult } from "./levels";
import { addDays } from "./mission";

/** `from` null = its first level. */
export type Gain = { key: string; name: string; from: number | null; to: number };

function levelsAt(results: LevelResult[], lifts: Lifts, day: string): Map<string, { name: string; level: number }> {
  const then = results.filter((r) => r.date <= day);
  const skills = levelsFrom(then, day);
  return new Map([
    ...SKILLS.flatMap((s) => (skills[s.key] === null ? [] : [[s.key, { name: s.name, level: skills[s.key]! }] as const])),
    ...fitness(then, { ...lifts, sets: lifts.sets.filter((x) => x.date <= day) }, day).all.flatMap(({ a, s }) => (s ? [[a.key, { name: a.name, level: s.level }] as const] : [])),
  ]);
}

export function gainsIn(results: LevelResult[], lifts: Lifts, start: string, end: string): Gain[] {
  const before = levelsAt(results, lifts, addDays(start, -1));
  return [...levelsAt(results, lifts, end)]
    .flatMap(([key, { name, level }]): Gain[] => {
      const from = before.get(key)?.level ?? null;
      return from === null || level > from ? [{ key, name, from, to: level }] : [];
    })
    .sort((a, b) => b.to - (b.from ?? 0) - (a.to - (a.from ?? 0)) || b.to - a.to)
    .slice(0, 6);
}

/** Adventures they had never done before those days. */
export function newPlaces(results: LevelResult[], start: string, end: string): number {
  const first = new Map<string, string>();
  for (const r of results)
    if (r.adventureId && r.date <= (first.get(r.adventureId) ?? r.date)) first.set(r.adventureId, r.date);
  return [...first.values()].filter((d) => d >= start && d <= end).length;
}
