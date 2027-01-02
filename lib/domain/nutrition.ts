// ---------------------------------------------------------------------------
// Nutrition: a week's food plan stacked up against published targets, as one
// 1–99 level (docs/LEVELS.md). The level is what the plan would give someone who
// follows it; once days are marked followed or not, days off the plan count as an
// average US diet. Vitamin and mineral targets are the FDA Daily Values, the same
// for everyone and the same as on a food label. Only calories and protein depend
// on the person. Pure + tested.
// ---------------------------------------------------------------------------

import { z } from "zod";

import { addDaysTo, toClock, toMin, type HealthActivity } from "./health";

// ---- Nutrients ---------------------------------------------------------------

/** Order matters: foods.json stores amounts per 100 g in this order. */
export const NUTRIENTS = [
  { key: "kcal", name: "Calories", unit: "" },
  { key: "protein", name: "Protein", unit: "g" },
  { key: "carbs", name: "Carbs", unit: "g" },
  { key: "fat", name: "Fat", unit: "g" },
  { key: "fiber", name: "Fiber", unit: "g", dv: 28 },
  { key: "satfat", name: "Saturated fat", unit: "g" },
  { key: "sugar", name: "Added sugar", unit: "g" },
  { key: "sodium", name: "Sodium", unit: "mg" },
  { key: "a", name: "Vitamin A", unit: "mcg", dv: 900 },
  { key: "c", name: "Vitamin C", unit: "mg", dv: 90 },
  { key: "d", name: "Vitamin D", unit: "mcg", dv: 20 },
  { key: "e", name: "Vitamin E", unit: "mg", dv: 15 },
  { key: "k", name: "Vitamin K", unit: "mcg", dv: 120 },
  { key: "b1", name: "Thiamin (B1)", unit: "mg", dv: 1.2 },
  { key: "b2", name: "Riboflavin (B2)", unit: "mg", dv: 1.3 },
  { key: "b3", name: "Niacin (B3)", unit: "mg", dv: 16 },
  { key: "b6", name: "Vitamin B6", unit: "mg", dv: 1.7 },
  { key: "folate", name: "Folate", unit: "mcg", dv: 400 },
  { key: "b12", name: "Vitamin B12", unit: "mcg", dv: 2.4 },
  { key: "choline", name: "Choline", unit: "mg", dv: 550 },
  { key: "calcium", name: "Calcium", unit: "mg", dv: 1300 },
  { key: "iron", name: "Iron", unit: "mg", dv: 18 },
  { key: "magnesium", name: "Magnesium", unit: "mg", dv: 420 },
  { key: "potassium", name: "Potassium", unit: "mg", dv: 4700 },
  { key: "zinc", name: "Zinc", unit: "mg", dv: 11 },
] as const;
export type Nutrient = (typeof NUTRIENTS)[number]["key"];
export type Amounts = Record<Nutrient, number>;
/** The 17 vitamins and minerals. */
export const MICROS = NUTRIENTS.slice(8) as ReadonlyArray<{ key: Nutrient; name: string; unit: string; dv: number }>;
const zero = () => Object.fromEntries(NUTRIENTS.map((n) => [n.key, 0])) as Amounts;

// ---- Foods -------------------------------------------------------------------

export type Food = {
  key: string;
  name: string;
  /** What the amounts below are for. */
  grams: number;
  n: Partial<Amounts>;
  /** First = the usual one. Weights in grams. */
  portions: Array<{ label: string; g: number }>;
};
/** [key, name, amounts per 100 g, [label, grams, label, grams…], 1 = amounts are per portion instead] */
export type FoodRow = [string, string, number[], Array<string | number>, 1?];

export const foodFromRow = ([key, name, per, p, own]: FoodRow): Food => ({
  key,
  name,
  grams: own ? 1 : 100,
  n: Object.fromEntries(NUTRIENTS.map((x, i) => [x.key, per[i] ?? 0])),
  portions: Array.from({ length: p.length / 2 }, (_, i) => ({ label: String(p[i * 2]), g: Number(p[i * 2 + 1]) })),
});

const GRAIN = /^(oatmeal|(brown|white|wild|sushi|basmati or jasmine) rice|quinoa|couscous|barley|buckwheat|(whole-wheat |gluten-free )?pasta|(egg|rice|soba) noodles|millet|bulgur|farro|amaranth), cooked$/i;
const BEAN = /^(black beans|kidney beans|pinto beans|white beans|navy beans|chickpeas|lentils|split peas|fava beans|mung beans|soybeans|black-eyed peas), cooked$/i;
const MEAT = /^(chicken|turkey|ground|duck|steak|beef|lamb|veal|bison|venison|moose|caribou|elk|rabbit|pork (chop|tenderloin)|salmon|cod|halibut|tilapia|shrimp|trout|mackerel|tuna steak|haddock|catfish|sea bass|snapper|swordfish|mahi-mahi|flounder|pollock|scallops)\b.*, cooked$/i;
/** Grams in a cup before cooking, where people measure it by the cup. */
const DRY_CUP: Array<[RegExp, number]> = [[/ rice,/i, 185], [/^oatmeal/i, 80], [/^quinoa/i, 170], [/^couscous/i, 173], [/^(lentils|split peas)/i, 192], [/^(.* beans|chickpeas|.* peas),/i, 185], [/^(barley|millet)/i, 200], [/^bulgur/i, 140]];

/** A cooked food weighed before cooking: what each raw or dry amount comes to on the plate.
 *  Meat and fish lose about a quarter of their weight. Dry grains all have close to 365
 *  calories per 100 g and dry beans 345, so the cooked ones say how much they grew. */
export function beforeCooking(f: Food): Food["portions"] {
  if (f.grams !== 100) return [];
  if (MEAT.test(f.name)) return [{ label: "g raw", g: 0.75 }, { label: "ounce raw", g: 21 }];
  const dry = GRAIN.test(f.name) ? 365 : /^soybeans/i.test(f.name) ? 446 : /^chickpeas/i.test(f.name) ? 378 : BEAN.test(f.name) ? 345 : 0;
  if (!dry || !f.n.kcal) return [];
  const grown = Math.round((dry / f.n.kcal) * 100) / 100;
  const cup = DRY_CUP.find(([re]) => re.test(f.name))?.[1];
  return [{ label: "g dry", g: grown }, ...(cup ? [{ label: "cup dry", g: Math.round(cup * grown) }] : [])];
}

/** Every word has to start a word of the name; names that start with it come first. */
export function searchFoods<T extends { name: string }>(foods: T[], query: string, max = 12): T[] {
  const words = query.toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored = foods.flatMap((f) => {
    const parts = f.name.toLowerCase().split(/[^a-z0-9%]+/);
    const hit = words.map((w) => parts.findIndex((p) => p.startsWith(w) || (w.endsWith("s") && p === w.slice(0, -1))));
    return hit.some((i) => i < 0) ? [] : [{ f, s: hit[0] * 10 + parts.length }];
  });
  // "Dry rolled oats" is "Oats, dry" here: then whatever shares its main word, closest first.
  if (scored.length === 0 && words.length > 1)
    for (const f of foods) {
      const parts = f.name.toLowerCase().split(/[^a-z0-9%]+/);
      const at = words.map((w) => (w.length < 3 ? -1 : parts.findIndex((p) => p.startsWith(w) || (w.endsWith("s") && p === w.slice(0, -1)))));
      if (at.includes(0)) scored.push({ f, s: at.filter((i) => i < 0).length * 100 + parts.length });
    }
  return scored.sort((a, b) => a.s - b.s).slice(0, max).map((x) => x.f);
}

// ---- The plan ------------------------------------------------------------------

export const PLAN_LIMITS = { meals: 40, foods: 30, custom: 60 };
const amount = z.number().min(0).max(100000);
const foodRef = z.string().regex(/^[a-z0-9_-]{1,40}$/);

const customFoodSchema = z.object({
  key: foodRef,
  name: z.string().trim().min(1).max(80),
  /** Per serving, as on the label. */
  n: z.partialRecord(z.enum(NUTRIENTS.map((x) => x.key) as [Nutrient, ...Nutrient[]]), amount),
});
const planSchema = z.object({
  meals: z
    .array(
      z.object({
        id: foodRef,
        name: z.string().trim().min(1).max(60),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
        /** 0 = Monday. */
        days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
        foods: z
          .array(
            z.object({
              food: foodRef,
              qty: z.number().positive().max(10000),
              /** The portion's label ("cup"), or "g". */
              unit: z.string().min(1).max(40),
            })
          )
          .max(PLAN_LIMITS.foods),
      })
    )
    .max(PLAN_LIMITS.meals),
  custom: z.array(customFoodSchema).max(PLAN_LIMITS.custom),
  /** For the calorie range. Null = skipped. */
  body: z
    .object({
      kg: z.number().min(25).max(400),
      cm: z.number().min(100).max(250),
      born: z.number().int().min(1900).max(2100),
      activity: z.number().int().min(0).max(3),
    })
    .nullable(),
});
export type NutritionPlan = z.infer<typeof planSchema>;
export type Meal = NutritionPlan["meals"][number];
export type PlanFood = Meal["foods"][number];
export type CustomFood = NutritionPlan["custom"][number];
export type Body = NonNullable<NutritionPlan["body"]>;

export const emptyPlan = (): NutritionPlan => ({ meals: [], custom: [], body: null });
export function parsePlan(v: unknown): NutritionPlan | null {
  const r = planSchema.safeParse(v);
  return r.success ? { ...r.data, meals: r.data.meals.map((m) => ({ ...m, days: [...new Set(m.days)].sort() })) } : null;
}
export const hasFood = (p: NutritionPlan) => p.meals.some((m) => m.foods.length > 0);

const customFood = (c: CustomFood): Food => ({ key: c.key, name: c.name, grams: 1, n: c.n, portions: [{ label: "serving", g: 1 }] });
export const planFoods = (plan: NutritionPlan, foods: Map<string, Food>): Map<string, Food> =>
  new Map([...foods, ...plan.custom.map((c) => [c.key, customFood(c)] as const)]);

/** One line of a meal in nutrients; null when the food or portion is gone. */
export function amountsOf(line: PlanFood, foods: Map<string, Food>): Partial<Amounts> | null {
  const f = foods.get(line.food);
  const g = line.unit === "g" && f?.grams === 100 ? 1 : f?.portions.find((p) => p.label === line.unit)?.g;
  if (!f || !g) return null;
  const x = (line.qty * g) / f.grams;
  return Object.fromEntries(Object.entries(f.n).map(([k, v]) => [k, v * x]));
}

/** An average day of the week. */
export function averageDay(plan: NutritionPlan, foods: Map<string, Food>): Amounts {
  const all = planFoods(plan, foods);
  const sum = zero();
  for (const m of plan.meals)
    for (const line of m.foods)
      for (const [k, v] of Object.entries(amountsOf(line, all) ?? {})) sum[k as Nutrient] += ((v ?? 0) * m.days.length) / 7;
  return sum;
}

/** Days of the week with nothing planned (0 = Monday). */
export const emptyDays = (plan: NutritionPlan): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => !plan.meals.some((m) => m.foods.length > 0 && m.days.includes(d)));

// ---- Targets --------------------------------------------------------------------

export const ACTIVITY = [
  { name: "Mostly sitting", factor: 1.2 },
  { name: "On my feet, or light exercise", factor: 1.4 },
  { name: "Exercise most days", factor: 1.6 },
  { name: "Hard training or physical work daily", factor: 1.8 },
];
export const MIN_AGE_FOR_CALORIES = 18;

/** Calories a day, wide enough for losing or gaining on purpose. Null under 18:
 *  growing bodies need a doctor or dietitian, not this formula. */
export function calorieRange(b: Body | null, year: number): { low: number; high: number } | null {
  if (!b || year - b.born < MIN_AGE_FOR_CALORIES) return null;
  // Mifflin–St Jeor, halfway between its two constants (83 kcal either way).
  const rest = 10 * b.kg + 6.25 * b.cm - 5 * (year - b.born) - 78;
  const steady = Math.max(rest, 800) * ACTIVITY[b.activity].factor;
  const r = (x: number) => Math.round(x / 50) * 50;
  return { low: Math.max(r(steady * 0.8), TOO_FEW_CALORIES), high: r(steady * 1.15) };
}

/** The most protein that research shows helping, in g per kg of body weight. */
const PROTEIN_PER_KG = 1.6;
/** Fat needs little protein, so weight counts up to this BMI. */
const PROTEIN_MAX_BMI = 27;
/** When height and weight aren't given: that much for a 62 kg adult. */
const PROTEIN_UNKNOWN = 100;
export const proteinTarget = (b: Body | null): number =>
  b ? PROTEIN_PER_KG * Math.min(b.kg, PROTEIN_MAX_BMI * (b.cm / 100) ** 2) : PROTEIN_UNKNOWN;

/** The most an adult should get in a day (NIH). `pills` = the limit is for supplements only. */
const UPPER: Partial<Record<Nutrient, { max: number; pills?: true }>> = {
  a: { max: 3000, pills: true },
  c: { max: 2000 },
  d: { max: 100 },
  e: { max: 1000, pills: true },
  b3: { max: 35, pills: true },
  b6: { max: 100 },
  folate: { max: 1667, pills: true },
  choline: { max: 3500 },
  calcium: { max: 2500 },
  iron: { max: 45 },
  magnesium: { max: 350, pills: true },
  zinc: { max: 40 },
};
const isPill = (f: Food | undefined) => f?.portions[0]?.label === "pill";

export type Line = {
  key: Nutrient;
  name: string;
  yours: number;
  unit: string;
  /** What's asked for, e.g. "1,900–2,700" or "under 2,300 mg". */
  target: string;
  /** 0–1. */
  score: number;
  /** Which way to go when it's short of 1. */
  move: "more" | "less" | null;
};

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
/** 1 inside the range, falling evenly to 0 at half the low end or 1.5 times the high end. */
function inRange(v: number, low: number, high: number): Pick<Line, "score" | "move"> {
  if (v < low) return { score: Math.max(0, 1 - (low - v) / (low / 2)), move: "more" };
  if (v > high) return { score: Math.max(0, 1 - (v - high) / (high / 2)), move: "less" };
  return { score: 1, move: null };
}
const atLeast = (v: number, goal: number): Pick<Line, "score" | "move"> =>
  v >= goal * 0.995 ? { score: 1, move: null } : { score: Math.max(0, v / goal), move: "more" };
/** 1 up to the limit, 0 at double. */
const atMost = (v: number, limit: number): Pick<Line, "score" | "move"> =>
  v <= limit ? { score: 1, move: null } : { score: Math.max(0, 2 - v / limit), move: "less" };

export type PlanScore = {
  /** 1–99, as if the plan is followed exactly. */
  level: number;
  day: Amounts;
  energy: Line | null;
  macros: Line[];
  limits: Line[];
  micros: Line[];
  /** What would raise the level most, biggest first. */
  fixes: Line[];
};

const WEIGHT = { energy: 10, macros: 20, limits: 20, micros: 40 };
/** An average US diet meets about 80% of this, which should read as 50 (docs/LEVELS.md). */
const CURVE = 3;
/** Less than this a day is too little for almost any adult, whatever's in it. */
export const TOO_FEW_CALORIES = 1200;
export const AVERAGE_DIET = 50;

export function scorePlan(plan: NutritionPlan, foods: Map<string, Food>, year: number): PlanScore | null {
  if (!hasFood(plan)) return null;
  const day = averageDay(plan, foods);
  if (day.kcal <= 0) return null;
  const make = (key: Nutrient, target: string, s: Pick<Line, "score" | "move">): Line => {
    const x = NUTRIENTS.find((n) => n.key === key)!;
    return { key, name: x.name, unit: x.unit, yours: day[key], target, ...s };
  };
  const range = calorieRange(plan.body, year);
  const starving = day.kcal < TOO_FEW_CALORIES;
  const energy = range
    ? make("kcal", `${fmt(range.low)}–${fmt(range.high)}`, inRange(day.kcal, range.low, range.high))
    : starving
      ? make("kcal", `${fmt(TOO_FEW_CALORIES)} or more`, atLeast(day.kcal, TOO_FEW_CALORIES))
      : null;
  // Shares of the calories, from the macros themselves so they add up to 100%.
  const kcal = day.protein * 4 + day.carbs * 4 + day.fat * 9 || day.kcal;
  const share = (g: number, per: number) => (g * per) / kcal;
  const grams = (low: number, high: number, per: number) => `${fmt((low * kcal) / per)}–${fmt((high * kcal) / per)} g`;
  const proteinLow = Math.max(proteinTarget(plan.body), (0.1 * kcal) / 4);
  const proteinHigh = Math.max((0.35 * kcal) / 4, proteinLow);
  const macros = [
    make("protein", `${fmt(proteinLow)}–${fmt(proteinHigh)} g`,
      day.protein < proteinLow ? atLeast(day.protein, proteinLow) : inRange(day.protein, proteinLow, proteinHigh)),
    make("carbs", grams(0.45, 0.65, 4), inRange(share(day.carbs, 4), 0.45, 0.65)),
    make("fat", grams(0.2, 0.35, 9), inRange(share(day.fat, 9), 0.2, 0.35)),
    make("fiber", "28 g or more", atLeast(day.fiber, 28)),
  ];
  const limits = [
    make("satfat", `under ${fmt((0.1 * kcal) / 9)} g`, atMost(share(day.satfat, 9), 0.1)),
    make("sugar", `under ${fmt((0.1 * kcal) / 4)} g`, atMost(share(day.sugar, 4), 0.1)),
    make("sodium", "under 2,300 mg", atMost(day.sodium, 2300)),
  ];
  const all = planFoods(plan, foods);
  const pills = averageDay({ ...plan, meals: plan.meals.map((m) => ({ ...m, foods: m.foods.filter((x) => isPill(all.get(x.food))) })) }, foods);
  const micros = MICROS.map((m) => {
    const top = UPPER[m.key];
    const over = top && (top.pills ? pills : day)[m.key] > top.max * 1.005;
    return over
      ? make(m.key, `${fmt(top.max)} ${m.unit} at most${top.pills ? " from pills" : ""}`, { score: 0, move: "less" })
      : make(m.key, `${fmtDv(m.dv)} ${m.unit}`, atLeast(day[m.key], m.dv));
  });

  const parts: Array<[number, Line[]]> = [
    ...(energy ? [[WEIGHT.energy, [energy]] as [number, Line[]]] : []),
    [WEIGHT.macros, macros],
    [WEIGHT.limits, limits],
    [WEIGHT.micros, micros],
  ];
  const total = parts.reduce((a, [w]) => a + w, 0);
  const enough = Math.min(1, day.kcal / TOO_FEW_CALORIES);
  const met = enough * parts.reduce((a, [w, ls]) => a + (w * ls.reduce((x, l) => x + l.score, 0)) / ls.length, 0) / total;
  const fixes = parts
    .flatMap(([w, ls]) => ls.map((l) => ({ l, cost: starving && l.key === "kcal" ? Infinity : ((1 - l.score) * w) / ls.length })))
    .filter((x) => x.l.score < 0.98)
    .sort((a, b) => b.cost - a.cost)
    .map((x) => x.l);
  return { level: Math.max(1, Math.min(99, Math.round(1 + 98 * met ** CURVE))), day, energy, macros, limits, micros, fixes };
}
const fmtDv = (n: number) => (n % 1 ? String(n) : n.toLocaleString("en-US"));

/** Needed before followed / not followed changes the level. */
export const MIN_MARKED_DAYS = 3;
/** Days off the plan count as an average diet, or as the plan if that's lower. */
export function levelFollowed(planLevel: number, followed: number, marked: number): number {
  if (marked < MIN_MARKED_DAYS) return planLevel;
  const s = Math.min(followed / marked, 1);
  return Math.round(planLevel * s + Math.min(planLevel, AVERAGE_DIET) * (1 - s));
}

/** Foods with the most of something in a usual portion. */
export function richestIn(key: Nutrient, foods: Iterable<Food>, count = 4): string[] {
  const per = (f: Food) => ((f.n[key] ?? 0) * (f.portions[0]?.g ?? 0)) / f.grams;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const f of [...foods].filter((x) => x.grams === 100).sort((a, b) => per(b) - per(a))) {
    // "Salmon, canned" and "Salmon, cooked" are one idea.
    const word = f.name.split(/[ ,(]/)[0].toLowerCase();
    if (seen.has(word)) continue;
    seen.add(word);
    out.push(f.name.split(/[,(]/)[0].trim().toLowerCase());
    if (out.length === count) break;
  }
  return out;
}

/** One day against the plan: 1 = followed it, 0 = not at all. `swap` = answers to SWAP_CHECKS. */
export type FoodDay = {
  day: string;
  score: number;
  swap: boolean[] | null;
  /** From ticking off each meal on the calendar. */
  meals?: { done: number; of: number };
  /** Today, with meals still to come: shown, and not counted yet. */
  open?: true;
};

// ---- Several plans, and which one when ----------------------------------------------

export const MAX_PLANS = 12;
export const PLAN_NAME = 40;
export type FoodPlan = { id: string; name: string; plan: NutritionPlan };
export type PlanStart = { day: string; planId: string };
/** One plan, from the day it was started until the day before the next. `to` = null: still on it. */
export type Stretch = { planId: string; from: string; to: string | null };

/** Newest first. Starting the one you're already on changes nothing. */
export function stretchesOf(starts: PlanStart[]): Stretch[] {
  const all: Stretch[] = [];
  for (const s of [...starts].sort((a, b) => a.day.localeCompare(b.day))) {
    const last = all[all.length - 1];
    if (last?.planId === s.planId) continue;
    if (last) last.to = addDaysTo(s.day, -1);
    all.push({ planId: s.planId, from: s.day, to: null });
  }
  return all.reverse();
}

/** How much of a stretch went to plan: days' worth followed, out of the days that were marked. */
export function followedIn(days: FoodDay[], from: string, to: string | null): { followed: number; marked: number } {
  const mine = days.filter((d) => !d.open && d.day >= from && (to === null || d.day <= to));
  return { followed: mine.reduce((n, d) => n + d.score, 0), marked: mine.length };
}

/** "Plan 3", or the next number nobody's using. */
export function nextPlanName(names: string[]): string {
  const taken = new Set(names.map((n) => n.trim().toLowerCase()));
  let n = names.length + 1;
  while (taken.has(`plan ${n}`)) n++;
  return `Plan ${n}`;
}

/** Something else than planned, and whether it was as good. Things anyone can see on a plate,
 *  each about where meals out usually differ from meals at home (docs/LEVELS.md). */
export const SWAP_CHECKS = [
  "About half of it was vegetables or fruit",
  "It had a palm-sized piece of protein",
  "It wasn't mostly fried, creamy or cheesy",
  "No sugary drink with it",
  "About as much food as I'd have had at home",
];
/** 4 of 5 is as good as the plan. One poor meal still leaves the rest of the day on it. */
export const swapScore = (answers: boolean[]): number => [0.5, 0.5, 0.6, 0.75, 1, 1][answers.filter(Boolean).length] ?? 0.5;

/** What goes on the calendar from a plan. */
export const FOLLOW_DAILY = "follow_plan";
export const FOLLOW_WEEKLY = "check_plan";

export const EAT_MEALS = "eat_meals";

const real = (p: NutritionPlan) => p.meals.filter((m) => m.foods.length > 0);
/** How many meals the plan has on a date. */
export const mealsOn = (p: NutritionPlan, date: string): number =>
  real(p).filter((m) => m.days.includes((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7)).length;
/** When they eat, on the day with the most meals. One without a time goes where it usually is. */
export function mealTimes(p: NutritionPlan): string[] {
  const usual = (name: string) =>
    /breakfast/i.test(name) ? "07:30" : /lunch/i.test(name) ? "12:30" : /dinner|supper/i.test(name) ? "18:30" : /snack/i.test(name) ? "15:30" : "12:00";
  const days = Array.from({ length: 7 }, (_, d) => real(p).filter((m) => m.days.includes(d)));
  const most = days.reduce((a, b) => (b.length > a.length ? b : a));
  const times: string[] = [];
  for (const t of most.map((m) => m.time ?? usual(m.name)).sort()) {
    // Two at the same time are still two to tick off.
    let at = t;
    while (times.includes(at)) at = toClock(toMin(at) + 15);
    times.push(at);
  }
  return times.sort();
}

export function nutritionActivities(plan: NutritionPlan): HealthActivity[] {
  const times = mealTimes(plan);
  return [
    ...(times.length > 1
      ? [{ kind: EAT_MEALS, name: "Eat my planned meals", why: `${times.length} a day, each ticked off at its own time. One bad meal isn’t a bad day.`, time: null, times, fills: true as const }]
      : []),
    { kind: FOLLOW_DAILY, name: "Follow my food plan", why: "One tap for the whole day.", time: null, fills: true },
    { kind: "meal_prep", name: "Meal prep", why: "Sundays, to cook for the week ahead.", time: null, weekly: true, notes: "Cook what keeps: grains, beans, meat, chopped vegetables. Your plan is in Levels, Nutrition." },
    { kind: FOLLOW_WEEKLY, name: "Food plan check-in", why: "Sundays, to fill in the week above.", time: null, weekly: true, notes: "In Levels, Nutrition: tap how each day went." },
  ];
}
