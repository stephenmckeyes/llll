// Which levels someone has, in the order the Levels page shows them: starred first, then
// whatever they did last. Pure, tested.

import { fitness, type Lifts } from "./abilities";
import { SKILLS, standing, type LevelResult } from "./levels";
import { STEP_SKILLS, type MySteps } from "./steps";

export function myLevelKeys({
  results,
  lifts,
  favorites,
  steps,
  todayStr,
}: {
  results: LevelResult[];
  lifts: Lifts;
  favorites: string[];
  steps: MySteps;
  todayStr: string;
}): string[] {
  const lastOf = (key: (typeof SKILLS)[number]["key"]) => {
    const s = standing(results, key, todayStr);
    if (!s) return null;
    // The latest one of its sport, not the one that proved the level.
    const { kind } = s.from;
    return results.reduce((a, r) => (r.kind === kind && r.date <= todayStr && r.date > a ? r.date : a), s.from.date);
  };
  const lifted = fitness(results, lifts, todayStr).all.some((x) => x.a.key === "strength" && x.s)
    ? lifts.sets.reduce((a, s) => (s.date > a ? s.date : a), "")
    : null;
  const earned = [
    ...SKILLS.map((s) => ({ key: s.key as string, on: lastOf(s.key) })),
    { key: "strength", on: lifted },
  ]
    .filter((x): x is { key: string; on: string } => x.on !== null)
    .sort((a, b) => b.on.localeCompare(a.on));
  return [...new Set([...favorites, ...earned.map((x) => x.key), ...STEP_SKILLS.filter((s) => steps[s.key]).map((s) => s.key as string)])];
}
