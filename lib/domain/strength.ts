// ---------------------------------------------------------------------------
// Strength levels (docs/LEVELS.md): total weight moved, one scale for everyone.
//
//   - Four main lifts have a table. Every other exercise is compared to the one
//     it is closest to (`like` × `factor`), from published averages.
//   - A set becomes an estimated one-rep max. Over 10 reps that estimate gets
//     poor, so the set only proves a floor for strength and counts toward
//     muscular endurance instead.
//   - Strength, power and muscular endurance read the same sets, on the same
//     exercises and areas. Each rep range measures one of them and only proves a
//     minimum for the others.
//   - A body weight move lifts a share of your body weight plus what you add.
//   - An area it only partly works gets a floor ("at least"), never a level.
//   - Strength and muscular endurance are the weakest of push, pull and legs, once
//     all three are known. Power is the best one: it's about the whole body moving fast.
//
// Pure and computed on read, like levels.ts.
// ---------------------------------------------------------------------------

import { KG_PER_LB } from "./cardio";
import { CURRENT_DAYS } from "./levels";

export type Area = "chest" | "shoulders" | "back" | "arms" | "core" | "front-legs" | "back-legs";
export const AREAS: Array<{ key: Area; name: string }> = [
  { key: "chest", name: "Chest" },
  { key: "shoulders", name: "Shoulders" },
  { key: "back", name: "Back" },
  { key: "arms", name: "Arms" },
  { key: "core", name: "Core" },
  { key: "front-legs", name: "Front of legs" },
  { key: "back-legs", name: "Back of legs" },
];
export const areaFor = (key: string) => AREAS.find((a) => a.key === key) ?? null;

type Base = "squat" | "bench" | "deadlift" | "press";
/** One-rep max in kg at levels 1, 25, 50, 75 and 99. 25 = the average beginner,
 *  50 = between intermediate and advanced, 75 = just past elite, the same places
 *  the running table has them; 99 = national class. */
const TABLE: Record<Base, number[]> = {
  squat: [20, 66, 152, 225, 305],
  bench: [15, 47, 115, 174, 235],
  deadlift: [25, 80, 178, 260, 355],
  press: [10, 32, 73, 108, 147],
};
const AT = [1, 25, 50, 75, 99];

export type Lift = {
  key: string;
  name: string;
  /** Other names people use. */
  also: string[];
  like: Base;
  /** Its usual one-rep max as a share of the main lift's. */
  factor: number;
  /** What gets typed: the whole weight, one dumbbell of a pair, or weight added to the body. */
  load: "total" | "each" | "body";
  /** Share of body weight a body weight move lifts. */
  body?: number;
  main: Area[];
  part: Area[];
};

const lift = (
  key: string,
  name: string,
  also: string,
  [like, factor]: [Base, number],
  load: Lift["load"] | number,
  main: Area[],
  part: Area[] = []
): Lift => ({
  key,
  name,
  also: also ? also.split(",") : [],
  like,
  factor,
  load: typeof load === "number" ? "body" : load,
  ...(typeof load === "number" ? { body: load } : {}),
  main,
  part,
});

export const LIFTS: Lift[] = [
  // Push
  lift("bench-press", "Bench press", "bench,barbell bench,barbell bench press,flat bench,bb bench", ["bench", 1], "total", ["chest"], ["shoulders", "arms"]),
  lift("incline-bench", "Incline bench press", "incline bench,incline press,incline barbell bench press", ["bench", 0.87], "total", ["chest"], ["shoulders", "arms"]),
  lift("decline-bench", "Decline bench press", "decline bench", ["bench", 1.06], "total", ["chest"], ["arms"]),
  lift("close-grip-bench", "Close-grip bench press", "close grip bench,cgbp", ["bench", 0.92], "total", ["arms", "chest"], ["shoulders"]),
  lift("floor-press", "Floor press", "barbell floor press", ["bench", 0.97], "total", ["chest"], ["arms"]),
  lift("dumbbell-bench", "Dumbbell bench press", "db bench,db bench press,dumbbell bench,dumbbell press", ["bench", 0.8], "each", ["chest"], ["shoulders", "arms"]),
  lift("incline-dumbbell-bench", "Incline dumbbell bench press", "incline db bench,incline dumbbell press,incline dumbbell bench,incline db press", ["bench", 0.77], "each", ["chest"], ["shoulders", "arms"]),
  lift("dumbbell-fly", "Dumbbell fly", "db fly,dumbbell flye,chest fly,dumbbell flyes,flyes", ["bench", 0.52], "each", ["chest"]),
  lift("push-up", "Push-up", "push ups,pushup,pushups,press up,press ups", ["bench", 1.25], 0.64, ["chest"], ["shoulders", "arms", "core"]),
  lift("knee-push-up", "Push-up from the knees", "knee push up,knee push ups,kneeling push up,kneeling push ups", ["bench", 1.25], 0.49, ["chest"], ["shoulders", "arms"]),
  lift("dip", "Dip", "dips,chest dip,tricep dip,triceps dips,parallel bar dip", ["bench", 1.25], 1, ["chest", "arms"], ["shoulders"]),
  lift("overhead-press", "Overhead press", "ohp,military press,strict press,shoulder press,standing press,barbell shoulder press,press", ["press", 1], "total", ["shoulders"], ["arms", "core"]),
  lift("seated-press", "Seated barbell press", "seated shoulder press,seated overhead press,seated military press", ["press", 1.18], "total", ["shoulders"], ["arms"]),
  lift("dumbbell-shoulder-press", "Dumbbell shoulder press", "db shoulder press,seated dumbbell press,dumbbell overhead press,db ohp,db overhead press", ["press", 1], "each", ["shoulders"], ["arms"]),
  lift("arnold-press", "Arnold press", "arnold", ["press", 0.81], "each", ["shoulders"], ["arms"]),
  lift("push-press", "Push press", "", ["press", 1.3], "total", ["shoulders"], ["arms", "front-legs"]),
  lift("lateral-raise", "Dumbbell lateral raise", "lateral raise,side raise,lat raise,db lateral raise,lateral raises,side raises", ["press", 0.57], "each", ["shoulders"]),
  lift("upright-row", "Upright row", "barbell upright row", ["press", 1.02], "total", ["shoulders"], ["back"]),
  // Pull
  lift("pull-up", "Pull-up", "pull ups,pullup,pullups,weighted pull up", ["bench", 1.05], 1, ["back"], ["arms"]),
  lift("chin-up", "Chin-up", "chin ups,chinup,chinups,weighted chin up", ["bench", 1.05], 1, ["back", "arms"]),
  lift("barbell-row", "Barbell row", "bent over row,bent over barbell row,bb row,row,barbell rows,bent over rows", ["bench", 0.88], "total", ["back"], ["arms", "back-legs"]),
  lift("pendlay-row", "Pendlay row", "pendlay", ["bench", 0.91], "total", ["back"], ["arms"]),
  lift("t-bar-row", "T-bar row", "t bar,landmine row", ["bench", 0.85], "total", ["back"], ["arms"]),
  lift("dumbbell-row", "Dumbbell row", "db row,one arm row,single arm dumbbell row,single arm row,one arm dumbbell row", ["bench", 0.89], "each", ["back"], ["arms"]),
  lift("inverted-row", "Inverted row", "inverted rows,body row,body rows,australian pull up", ["bench", 0.67], 0.5, ["back"], ["arms"]),
  lift("shrug", "Barbell shrug", "shrugs,barbell shrugs", ["deadlift", 0.89], "total", ["back"]),
  // Arms
  lift("barbell-curl", "Barbell curl", "bicep curl,biceps curl,curl,curls,bb curl,barbell curls,bicep curls", ["press", 0.75], "total", ["arms"]),
  lift("ez-bar-curl", "EZ bar curl", "ez curl", ["press", 0.72], "total", ["arms"]),
  lift("preacher-curl", "Preacher curl", "", ["press", 0.72], "total", ["arms"]),
  lift("dumbbell-curl", "Dumbbell curl", "db curl,dumbbell bicep curl,dumbbell curls,db curls", ["press", 0.73], "each", ["arms"]),
  lift("hammer-curl", "Hammer curl", "hammer curls,dumbbell hammer curl", ["press", 0.78], "each", ["arms"]),
  lift("skull-crusher", "Lying triceps extension", "skull crushers,skullcrusher,skullcrushers,lying tricep extension", ["press", 0.7], "total", ["arms"]),
  // Legs
  lift("squat", "Squat", "squats,back squat,barbell squat,barbell back squat,high bar squat,low bar squat", ["squat", 1], "total", ["front-legs"], ["back-legs", "core"]),
  lift("front-squat", "Front squat", "front squats,barbell front squat", ["squat", 0.8], "total", ["front-legs"], ["core", "back-legs"]),
  lift("goblet-squat", "Goblet squat", "goblet squats", ["squat", 0.33], "total", ["front-legs"], ["core", "back-legs"]),
  lift("barbell-lunge", "Barbell lunge", "barbell lunges", ["squat", 0.66], "total", ["front-legs"], ["back-legs"]),
  lift("dumbbell-lunge", "Dumbbell lunge", "lunge,lunges,dumbbell lunges,walking lunge,walking lunges,db lunge", ["squat", 0.5], "each", ["front-legs"], ["back-legs"]),
  lift("split-squat", "Dumbbell split squat", "bulgarian split squat,split squat,bulgarian split squats,dumbbell bulgarian split squat", ["squat", 0.52], "each", ["front-legs"], ["back-legs"]),
  lift("deadlift", "Deadlift", "deadlifts,conventional deadlift,barbell deadlift,dl", ["deadlift", 1], "total", ["back-legs", "back"], ["front-legs", "core"]),
  lift("sumo-deadlift", "Sumo deadlift", "sumo", ["deadlift", 1.07], "total", ["back-legs"], ["front-legs", "back"]),
  lift("hex-bar-deadlift", "Hex bar deadlift", "trap bar deadlift,trap bar,hex bar", ["deadlift", 1.06], "total", ["back-legs", "front-legs"], ["back"]),
  lift("romanian-deadlift", "Romanian deadlift", "rdl,rdls,barbell rdl", ["deadlift", 0.81], "total", ["back-legs"], ["back"]),
  lift("stiff-leg-deadlift", "Stiff-leg deadlift", "stiff legged deadlift,straight leg deadlift,sldl", ["deadlift", 0.86], "total", ["back-legs"], ["back"]),
  lift("dumbbell-rdl", "Dumbbell Romanian deadlift", "db rdl,dumbbell deadlift,dumbbell rdl", ["deadlift", 0.58], "each", ["back-legs"], ["back"]),
  lift("hip-thrust", "Hip thrust", "barbell hip thrust,hip thrusts,glute bridge,barbell glute bridge", ["deadlift", 1.02], "total", ["back-legs"]),
  lift("good-morning", "Good morning", "good mornings", ["deadlift", 0.63], "total", ["back-legs"], ["back"]),
  // Whole body
  lift("power-clean", "Power clean", "clean,cleans,power cleans", ["deadlift", 0.56], "total", ["back-legs"], ["back", "front-legs", "shoulders"]),
  lift("clean-and-jerk", "Clean and jerk", "clean & jerk,c&j", ["deadlift", 0.6], "total", ["back-legs"], ["back", "front-legs", "shoulders"]),
  lift("snatch", "Snatch", "power snatch", ["deadlift", 0.5], "total", ["back-legs"], ["back", "front-legs", "shoulders"]),
  // Core
  lift("hanging-leg-raise", "Hanging leg raise", "hanging leg raises,leg raise,leg raises,toes to bar", ["press", 0.65], 0.33, ["core"]),
  lift("ab-wheel", "Ab wheel rollout", "ab wheel,ab rollout,ab wheel rollouts,rollouts", ["bench", 0.68], 0.49, ["core"], ["back"]),
  lift("sit-up", "Sit-up", "sit ups,situp,situps", ["press", 1.8], 0.5, ["core"]),
];

const norm = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const BY_NAME = new Map<string, Lift>();
for (const l of LIFTS) for (const n of [l.name, l.key, ...l.also]) BY_NAME.set(norm(n), l);

/** The exercise a typed name means, or null when it isn't one with a level. */
export const matchLift = (name: string): Lift | null => BY_NAME.get(norm(name)) ?? null;
export const liftFor = (key: string): Lift | null => LIFTS.find((l) => l.key === key) ?? null;

/** Search by any name; the best matches first. */
export function searchLifts(q: string, area?: Area): Lift[] {
  const n = norm(q);
  const words = n.split(" ").filter(Boolean);
  const score = (l: Lift) => {
    const names = [l.name, ...l.also].map(norm);
    const hit = !n ? 0 : names.includes(n) ? 0 : names.some((x) => x.startsWith(n)) ? 1 : names.some((x) => words.every((w) => x.includes(w))) ? 2 : -1;
    return hit < 0 ? -1 : hit * 3 + (!area || l.main.includes(area) ? 0 : l.part.includes(area) ? 1 : 2);
  };
  return LIFTS.map((l, i) => ({ l, i, s: score(l) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.l);
}

// ---- One set → a level ---------------------------------------------------------

export type LiftSet = {
  id: string;
  date: string;
  /** Catalog key, or the name typed in a workout. */
  lift: string;
  reps: number;
  /** As typed: total, one dumbbell, or added weight. */
  kg: number | null;
  source: "manual" | "workout";
  label: string | null;
};
export type BodyWeight = { day: string; kg: number };

/** Used until someone enters a weight: light on purpose, so the level can only go up. */
export const ASSUMED_BODY_KG = 50;
const MAX_REPS = 10;
/** What a lift says about an area it only partly works. */
const PART = 0.6;

/** The weight entered closest before the day, else the first one after it. */
export function bodyWeightOn(all: BodyWeight[], day: string): number | null {
  const sorted = [...all].sort((a, b) => a.day.localeCompare(b.day));
  return (sorted.filter((w) => w.day <= day).at(-1) ?? sorted[0])?.kg ?? null;
}

/** Total weight one rep moves. */
function moved(l: Lift, kg: number | null, bodyKg: number): number {
  return (l.load === "each" ? 2 : 1) * (kg ?? 0) + (l.body ?? 0) * bodyKg;
}

const oneRep = (kg: number, reps: number) => (reps === 1 ? kg : kg * (1 + reps / 30));

function levelAt(base: Base, kg: number): number {
  const t = TABLE[base];
  if (kg <= t[0]) return 1;
  let i = 1;
  while (i < t.length - 1 && kg > t[i]) i++;
  return Math.min(99, AT[i - 1] + ((AT[i] - AT[i - 1]) * (kg - t[i - 1])) / (t[i] - t[i - 1]));
}
function kgAt(base: Base, level: number): number {
  const t = TABLE[base];
  let i = 1;
  while (i < AT.length - 1 && level > AT[i]) i++;
  return t[i - 1] + ((t[i] - t[i - 1]) * (level - AT[i - 1])) / (AT[i] - AT[i - 1]);
}

export type ScoredSet = {
  set: LiftSet;
  lift: Lift;
  /** Strength level; a floor when `floor` is true. */
  level: number;
  floor: boolean;
  /** Muscular endurance level: sets over 10 reps only. */
  endurance: number | null;
  /** The body weight was guessed, on the light side. */
  guessed: boolean;
};

/** What the same sets say: how much, how fast, how many times. */
export type Quality = "strength" | "power" | "muscular";
export const isQuality = (v: unknown): v is Quality => v === "strength" || v === "power" || v === "muscular";
/** Lifts that only work when they're done fast, so they show power themselves. */
const EXPLOSIVE = ["power-clean", "clean-and-jerk", "snatch", "push-press"];
const FAST_REPS = 5;
/** The least of one that another proves. Careful on purpose: it only ever reads "at least". */
const PROVES = { muscular: 0.75, power: 0.6 };

/** One set's level for strength, power or muscular endurance, and whether it only shows a minimum. */
export function says(s: ScoredSet, q: Quality): { level: number; floor: boolean } | null {
  if (q === "strength") return { level: s.level, floor: s.floor };
  if (q === "muscular")
    return s.endurance !== null
      ? { level: s.endurance, floor: s.guessed }
      : s.level * PROVES.muscular >= 2
        ? { level: s.level * PROVES.muscular, floor: true }
        : null;
  // Light sets of many reps say nothing about speed.
  if (s.endurance !== null) return null;
  if (EXPLOSIVE.includes(s.lift.key)) return { level: s.level, floor: s.set.reps > FAST_REPS };
  return s.level * PROVES.power >= 2 ? { level: s.level * PROVES.power, floor: true } : null;
}

export function scoreSet(set: LiftSet, weights: BodyWeight[]): ScoredSet | null {
  const l = liftFor(set.lift) ?? matchLift(set.lift);
  if (!l || set.reps < 1) return null;
  if (l.load !== "body" && !set.kg) return null;
  const known = l.load === "body" ? bodyWeightOn(weights, set.date) : null;
  const kg = moved(l, set.kg, known ?? ASSUMED_BODY_KG);
  const long = set.reps > MAX_REPS;
  const at = (reps: number) => levelAt(l.like, oneRep(kg, reps) / l.factor);
  return {
    set,
    lift: l,
    level: at(Math.min(set.reps, MAX_REPS)),
    floor: long || (l.load === "body" && known === null),
    endurance: long ? at(Math.min(set.reps, 100)) : null,
    guessed: l.load === "body" && known === null,
  };
}
export const scoreSets = (sets: LiftSet[], weights: BodyWeight[]): ScoredSet[] =>
  sets.flatMap((s) => scoreSet(s, weights) ?? []);

/** Past any drug-tested record, so it has to be a typo. */
export function tooHeavy(l: Lift, kg: number | null, reps: number, bodyKg: number | null): boolean {
  const one = oneRep(moved(l, kg, bodyKg ?? ASSUMED_BODY_KG), Math.min(reps, MAX_REPS)) / l.factor;
  return one > TABLE[l.like][4] * 1.7;
}

// ---- Standings ------------------------------------------------------------------

export type LiftStanding = {
  level: number;
  exact: number;
  state: "measured" | "at_least" | "old";
  from: { date: string };
  best: ScoredSet;
};

const daysAgo = (today: string, d: string) =>
  (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86400000;

function best(all: Array<{ s: ScoredSet; level: number; floor: boolean }>, today: string): LiftStanding | null {
  if (all.length === 0) return null;
  // Highest first; on a tie, a real test before a floor.
  const sorted = [...all].sort((a, b) => b.level - a.level || Number(a.floor) - Number(b.floor));
  const current = sorted.find((x) => daysAgo(today, x.s.set.date) <= CURRENT_DAYS);
  const top = current ?? sorted[0];
  return {
    level: Math.floor(top.level + 1e-6),
    exact: top.level,
    state: !current ? "old" : top.floor ? "at_least" : "measured",
    from: { date: top.s.set.date },
    best: top.s,
  };
}

const sayings = (scored: ScoredSet[], q: Quality) =>
  scored.flatMap((s) => {
    const x = says(s, q);
    return x ? [{ s, ...x }] : [];
  });

export const liftStanding = (scored: ScoredSet[], key: string, today: string, q: Quality = "strength") =>
  best(sayings(scored.filter((s) => s.lift.key === key), q), today);

export function areaStanding(scored: ScoredSet[], area: Area, today: string, q: Quality = "strength"): LiftStanding | null {
  return best(
    sayings(scored, q).flatMap((x) =>
      x.s.lift.main.includes(area)
        ? [x]
        : x.s.lift.part.includes(area) && x.level * PART >= 2
          ? [{ ...x, level: x.level * PART, floor: true }]
          : []
    ),
    today
  );
}

const GROUPS: Array<{ name: string; areas: Area[] }> = [
  { name: "a push (such as a bench press or push-ups)", areas: ["chest", "shoulders"] },
  { name: "a pull (such as a row or pull-ups)", areas: ["back"] },
  { name: "a leg lift (such as a squat or deadlift)", areas: ["front-legs", "back-legs"] },
];

export type Strength = {
  /** The weakest of push, pull and legs; null until all three are known. */
  standing: LiftStanding | null;
  /** What still has to be logged. */
  missing: string[];
};

/** Power from lifts: the best one that's fast or uses the legs, since it's said as a sprint.
 *  Sprints are added in abilities.ts. */
export const liftedPower = (scored: ScoredSet[], today: string) =>
  best(
    sayings(
      scored.filter((s) => EXPLOSIVE.includes(s.lift.key) || s.lift.main.some((a) => a === "front-legs" || a === "back-legs")),
      "power"
    ),
    today
  );

/** Partly worked areas don't count here: a bench press alone can't stand for pulling. */
export function strength(scored: ScoredSet[], today: string, q: "strength" | "muscular" = "strength"): Strength {
  const groups = GROUPS.map((g) => ({
    g,
    s: best(sayings(scored.filter((s) => s.lift.main.some((a) => g.areas.includes(a))), q), today),
  }));
  const missing = groups.filter((x) => !x.s || x.s.state === "old").map((x) => x.g.name);
  if (missing.length > 0) return { standing: null, missing };
  const weakest = groups.map((x) => x.s!).sort((a, b) => a.exact - b.exact)[0];
  return { standing: weakest, missing };
}

// ---- Words ----------------------------------------------------------------------

export type LiftUnit = "kg" | "lb";
export const toUnit = (kg: number, u: LiftUnit) => (u === "lb" ? kg / KG_PER_LB : kg);
export const fromUnit = (n: number, u: LiftUnit) => (u === "lb" ? n * KG_PER_LB : n);

/** What goes on the bar, rounded up to a weight that exists. */
function plates(kg: number, u: LiftUnit): string {
  const step = u === "lb" ? 5 : 2.5;
  return `${Math.ceil(toUnit(kg, u) / step - 1e-6) * step} ${u}`;
}

/** What reaches a level on one lift: "185 lb × 5" or "12 reps". */
export function liftMeaning(l: Lift, level: number, u: LiftUnit, bodyKg: number | null, at = 5): string {
  const need = kgAt(l.like, level) * l.factor;
  if (l.load !== "body") {
    const each = l.load === "each" ? 2 : 1;
    return `${plates(need / oneRep(1, at) / each, u)}${each === 2 ? " each" : ""} × ${at}`;
  }
  const own = (l.body ?? 1) * (bodyKg ?? ASSUMED_BODY_KG);
  const reps = need <= own ? 1 : Math.max(2, Math.ceil((need / own - 1) * 30 - 1e-6));
  // Past 10 reps strength needs weight, not more reps.
  if (reps <= MAX_REPS) return `${reps} ${reps === 1 ? "rep" : "reps"}`;
  return `${plates(need / oneRep(1, at) - own, u)} added × ${at}`;
}

/** A level in main lifts: "Squat 285 lb, bench 215 lb, deadlift 335 lb". */
export function strengthMeaning(level: number, u: LiftUnit): string {
  const once = (b: Base) => plates(kgAt(b, level), u);
  return `Squat ${once("squat")}, bench ${once("bench")}, deadlift ${once("deadlift")}, once each`;
}

/** "Squat 185 lb × 20", or on one lift just "65 lb × 20" or "34 reps". */
export function enduranceMeaning(level: number, u: LiftUnit, l?: Lift, bodyKg: number | null = null): string {
  if (!l) return `Squat ${plates(kgAt("squat", level) / oneRep(1, 20), u)} × 20`;
  const need = kgAt(l.like, level) * l.factor;
  if (l.load !== "body") return `${plates(need / oneRep(1, 20) / (l.load === "each" ? 2 : 1), u)}${l.load === "each" ? " each" : ""} × 20`;
  const own = (l.body ?? 1) * (bodyKg ?? ASSUMED_BODY_KG);
  const reps = Math.max(MAX_REPS + 1, Math.ceil((need / own - 1) * 30 - 1e-6));
  return reps <= 100 ? `${reps} reps` : `${plates(need / oneRep(1, 20) - own, u)} added × 20`;
}

export function formatSet(s: Pick<LiftSet, "reps" | "kg">, l: Lift, u: LiftUnit): string {
  const kg = s.kg ? `${Math.round(toUnit(s.kg, u) * 10) / 10} ${u}` : null;
  if (l.load === "body") return `${s.reps} ${s.reps === 1 ? "rep" : "reps"}${kg ? ` + ${kg}` : ""}`;
  return `${kg ?? "–"}${l.load === "each" ? " each" : ""} × ${s.reps}`;
}

/** What builds each one, and which sets measure it. */
export const QUALITIES: Record<Quality, { name: string; short: string; train: string; counts: string }> = {
  strength: {
    name: "Strength",
    short: "Strength",
    train: "Two or three sets of 5 to 8, twice a week. Add a little weight once every rep feels solid.",
    counts: "Sets of 1 to 10 reps measure it. Longer ones show a minimum.",
  },
  power: {
    name: "Power",
    short: "Power",
    train: "Three to five sets of 2 to 5 fast reps with full rests: cleans, push presses, jumps or short sprints.",
    counts: "Sprints and fast lifts of 1 to 5 reps (clean, snatch, push press) measure it. Other heavy sets show a minimum.",
  },
  muscular: {
    name: "Muscular endurance",
    short: "Endurance",
    train: "Two or three sets of 15 to 25 with short rests, twice a week.",
    counts: "Sets of more than 10 reps measure it. Heavier ones show a minimum.",
  },
};

