// ---------------------------------------------------------------------------
// Abilities: the layer above skills on /levels (docs/LEVELS.md). An ability's
// level comes from the same results as the skills under it. With no direct test
// it is a floor, "at least", worked out from what the results already prove:
//   - a run averages its pace, so some stretch of every shorter distance in it
//     was at least that fast;
//   - a timed hike is at least as good as covering its effort distance on the
//     flat in the same time.
// Pure and computed on read, like levels.ts.
// ---------------------------------------------------------------------------

import type { DistUnit } from "./cardio";
import {
  CURRENT_DAYS,
  effortKm,
  hikeLevel,
  levelMeaning,
  resultLevel,
  runLevel,
  type LevelResult,
  type SkillKey,
} from "./levels";

export type AbilityKey =
  | "aerobic"
  | "muscular"
  | "anaerobic"
  | "power"
  | "strength"
  | "mobility"
  | "balance";

export type Ability = {
  key: AbilityKey;
  name: string;
  emoji: string;
  covers: string;
  /** Skills that draw on it, the best test first. Empty = nothing measures it yet. */
  skills: SkillKey[];
  train: string | null;
};

export const ABILITIES: Ability[] = [
  {
    key: "aerobic",
    name: "Aerobic endurance",
    emoji: "🫁",
    covers: "Keeping a steady effort going",
    skills: ["distance", "ultra", "middle", "hiking"],
    train: "Mostly easy running or hiking you can talk through, plus one harder session a week.",
  },
  {
    key: "muscular",
    name: "Muscular endurance",
    emoji: "🦵",
    covers: "Legs that keep working all day",
    skills: ["hiking", "ultra"],
    train: "Longer days on your feet, adding distance or climb a little at a time.",
  },
  {
    key: "anaerobic",
    name: "Anaerobic endurance",
    emoji: "🔥",
    covers: "Hard efforts of about 30 seconds to 2 minutes",
    skills: ["middle", "sprint"],
    train: "Hard repeats of 200 to 400 m with full rests, once a week.",
  },
  {
    key: "power",
    name: "Power",
    emoji: "⚡",
    covers: "Short, explosive efforts",
    skills: ["sprint"],
    train: "Short, all-out sprints with full rests, once or twice a week.",
  },
  { key: "strength", name: "Strength", emoji: "🏋️", covers: "Moving heavy things", skills: [], train: null },
  { key: "mobility", name: "Mobility", emoji: "🤸", covers: "Moving freely through a full range", skills: [], train: null },
  { key: "balance", name: "Balance", emoji: "🧘", covers: "Staying steady on uneven ground", skills: [], train: null },
];

export const abilityFor = (key: string): Ability | null => ABILITIES.find((a) => a.key === key) ?? null;
export const abilitiesOf = (skill: SkillKey): Ability[] => ABILITIES.filter((a) => a.skills.includes(skill));

/** What a result says about an ability: a direct test, or only a floor. */
function evidence(r: LevelResult, key: AbilityKey): { level: number; direct: boolean } | null {
  const scored = (level: number | null, direct: boolean) => (level === null ? null : { level, direct });
  // A run shows the legs last at least that long; a hike or an ultra tests them.
  if (key === "muscular") return scored(resultLevel(r, "hiking"), r.kind === "hike" || r.distanceM > 43000);
  if (!r.timeSec || r.estimated) return null;
  if (r.kind === "hike") {
    if (key !== "aerobic" || hikeLevel(r) === null) return null;
    const flatM = effortKm({ ...r, packKg: null }) * 1000;
    return flatM < 1500 ? null : scored(runLevel(flatM, r.timeSec), false);
  }
  // The same average pace over a shorter distance.
  const within = (m: number) => runLevel(m, (r.timeSec as number) * (m / r.distanceM));
  const own = runLevel(r.distanceM, r.timeSec);
  if (own === null) return null;
  if (key === "aerobic") return r.distanceM >= 1500 ? scored(own, true) : null;
  if (key === "anaerobic") {
    if (r.distanceM > 1000) return scored(within(400), false);
    return r.distanceM >= 300 ? scored(own, true) : null;
  }
  if (key === "power") return r.distanceM > 210 ? scored(within(200), false) : scored(own, true);
  return null;
}

export type AbilityStanding = {
  level: number;
  exact: number;
  /** measured: a direct test. at_least: only a floor. old: nothing in the last year. */
  state: "measured" | "at_least" | "estimated" | "old";
  from: LevelResult;
};

export function abilityStanding(results: LevelResult[], key: AbilityKey, today: string): AbilityStanding | null {
  const now = Date.parse(`${today}T00:00:00Z`);
  const all = results
    .flatMap((r) => {
      const e = evidence(r, key);
      // A floor at the very bottom of the scale says nothing.
      return e && (e.direct || e.level >= 2) ? [{ ...e, r }] : [];
    })
    .sort((a, b) => b.level - a.level || Number(b.direct) - Number(a.direct));
  if (all.length === 0) return null;
  const current = all.find((e) => (now - Date.parse(`${e.r.date}T00:00:00Z`)) / 86400000 <= CURRENT_DAYS);
  const top = current ?? all[0];
  return {
    level: Math.floor(top.level + 1e-6),
    exact: top.level,
    state: !current ? "old" : top.r.estimated ? "estimated" : top.direct ? "measured" : "at_least",
    from: top.r,
  };
}

const TESTED_BY: Partial<Record<AbilityKey, SkillKey>> = {
  aerobic: "distance",
  muscular: "hiking",
  anaerobic: "middle",
  power: "sprint",
};

/** What a level of this ability looks like: "5K in 25:00". */
export function abilityMeaning(key: AbilityKey, level: number, u: DistUnit): string | null {
  const skill = TESTED_BY[key];
  return skill ? levelMeaning(skill, Math.max(1, level), u) : null;
}

/** The measured ability furthest behind the best one. Never one that is only a
 *  floor: missing data isn't weakness. */
export function weakLink(all: Array<[AbilityKey, AbilityStanding | null]>): AbilityKey | null {
  const measured = all.filter((e): e is [AbilityKey, AbilityStanding] => e[1]?.state === "measured");
  if (measured.length < 2) return null;
  measured.sort((a, b) => a[1].level - b[1].level);
  return measured[measured.length - 1][1].level - measured[0][1].level >= 5 ? measured[0][0] : null;
}
