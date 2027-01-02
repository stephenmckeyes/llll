// ---------------------------------------------------------------------------
// Abilities: the layer above skills on /levels (docs/LEVELS.md). An ability's
// level comes from the same results as the skills under it. With no direct test
// it is a floor, "at least", worked out from what the results already prove:
//   - a run averages its pace, so some stretch of every shorter distance in it
//     was at least that fast;
//   - a timed hike is at least as good as covering its effort distance on the
//     flat in the same time;
//   - a ride, swim or ski counts as a careful share of its distance on foot, and
//     a swim's pace over 100 m as a hard 400 m. A swim or ride never raises a
//     running level, only this floor.
// Rides can't show anaerobic endurance or power: without a power meter, a short
// one says more about the hill, the wind and the drafting than the rider.
// Strength and muscular endurance come from lifts instead (strength.ts), and power from
// both: the best of a sprint and a lift.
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
import { rideKm } from "./sports";
import {
  QUALITIES,
  liftedPower,
  scoreSets,
  strength,
  type BodyWeight,
  type LiftSet,
  type ScoredSet,
} from "./strength";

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
  /** Skills that draw on it, the best test first. Mobility and balance have no test yet. */
  skills: SkillKey[];
  train: string | null;
};

export const ABILITIES: Ability[] = [
  {
    key: "aerobic",
    name: "Aerobic endurance",
    emoji: "🫁",
    covers: "Keeping a steady effort going",
    skills: ["distance", "ultra", "middle", "hiking", "cycling", "swimming", "skiing"],
    train: "Mostly easy work you can talk through, plus one harder session a week.",
  },
  {
    key: "anaerobic",
    name: "Anaerobic endurance",
    emoji: "🔥",
    covers: "Hard efforts of about 30 seconds to 2 minutes",
    skills: ["middle", "sprint", "swimming"],
    train: "Hard repeats of 200 to 400 m with full rests, once a week.",
  },
  {
    key: "power",
    name: "Power",
    emoji: "⚡",
    covers: "Short, explosive efforts",
    skills: ["sprint"],
    train: QUALITIES.power.train,
  },
  { key: "muscular", name: "Muscular endurance", emoji: "🔁", covers: "Lifting the same weight many times", skills: ["climbing"], train: QUALITIES.muscular.train },
  { key: "strength", name: "Strength", emoji: "🏋️", covers: "Moving heavy things", skills: ["climbing"], train: QUALITIES.strength.train },
  { key: "mobility", name: "Mobility", emoji: "🤸", covers: "Moving freely through a full range", skills: ["climbing"], train: null },
  { key: "balance", name: "Balance", emoji: "🧘", covers: "Staying steady on uneven ground", skills: ["climbing", "skiing"], train: null },
];

export const abilityFor = (key: string): Ability | null => ABILITIES.find((a) => a.key === key) ?? null;
export const abilitiesOf = (skill: SkillKey): Ability[] => ABILITIES.filter((a) => a.skills.includes(skill));

/** Metres on flat ground that cost at least as much: about 4 km of riding, 1.5 km
 *  of skiing or a third of a km of swimming per km on foot, rounded against you. */
function onFootM(r: LevelResult): number | null {
  if (r.kind === "hike") return hikeLevel(r) === null ? null : effortKm({ ...r, packKg: null }) * 1000;
  if (r.kind === "bike") return resultLevel(r, "cycling") === null ? null : (rideKm(r) * 1000) / 4;
  if (r.kind === "ski") return resultLevel(r, "skiing") === null ? null : r.distanceM / 1.5;
  if (r.kind === "swim") return resultLevel(r, "swimming") === null ? null : r.distanceM * 3;
  return null;
}

/** What a result says about an ability: a direct test, or only a floor. */
function evidence(r: LevelResult, key: AbilityKey): { level: number; direct: boolean } | null {
  const scored = (level: number | null, direct: boolean) => (level === null ? null : { level, direct });
  if (!r.timeSec || r.estimated) return null;
  if (r.kind === "swim" && key === "anaerobic") {
    // 4 m of running per m swum, at the average pace: 100 m in 1:00 is worth a 60-second 400 m.
    return resultLevel(r, "swimming") === null ? null : scored(runLevel(400, (r.timeSec * 100) / r.distanceM), false);
  }
  if (r.kind !== "run") {
    const flatM = key === "aerobic" ? onFootM(r) : null;
    return flatM === null || flatM < 1500 ? null : scored(runLevel(flatM, r.timeSec), false);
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
  from: { date: string };
};

/** Lifts and the body weights entered so far. */
export type Lifts = { sets: LiftSet[]; weights: BodyWeight[] };

export type Fitness = {
  all: Array<{ a: Ability; s: AbilityStanding | null }>;
  weakest: AbilityKey | null;
  /** What strength still needs before it has a level. */
  missing: string[];
};

/** Every ability, from everything logged. */
export function fitness(results: LevelResult[], lifts: Lifts, today: string): Fitness {
  const scored = scoreSets(lifts.sets, lifts.weights);
  const str = strength(scored, today);
  const all = ABILITIES.map((a) => ({
    a,
    s:
      a.key === "strength"
        ? str.standing
        : a.key === "muscular"
          ? strength(scored, today, "muscular").standing
          : a.key === "power"
            ? powerStanding(results, scored, today)
            : abilityStanding(results, a.key, today),
  }));
  return { all, weakest: weakLink(all.map(({ a, s }) => [a.key, s])), missing: str.missing };
}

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

/** The best of a sprint and a lift. One from this year beats an old one. */
export function powerStanding(results: LevelResult[], scored: ScoredSet[], today: string): (AbilityStanding & { best?: ScoredSet }) | null {
  const both = [abilityStanding(results, "power", today), liftedPower(scored, today)].filter((s) => s !== null);
  return both.sort((a, b) => Number(a.state === "old") - Number(b.state === "old") || b.exact - a.exact)[0] ?? null;
}

const TESTED_BY: Partial<Record<AbilityKey, SkillKey>> = {
  aerobic: "distance",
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
