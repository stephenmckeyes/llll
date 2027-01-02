import { describe, expect, it } from "vitest";

import { FOODS } from "@/lib/data/foods";
import {
  AVERAGE_DIET,
  averageDay,
  calorieRange,
  emptyDays,
  emptyPlan,
  followedIn,
  levelFollowed,
  nextPlanName,
  parsePlan,
  richestIn,
  swapScore,
  scorePlan,
  searchFoods,
  stretchesOf,
  type Amounts,
  type Food,
  type NutritionPlan,
  proteinTarget,
} from "@/lib/domain/nutrition";
import { asFood, closest, parsePlanText, planToText } from "@/lib/domain/plan-text";

const food = (key: string, name: string, n: Partial<Amounts>, portions = [{ label: "cup", g: 200 }]): Food => ({
  key, name, grams: 100, n, portions,
});
const oats = food("oats", "Oatmeal, cooked", { kcal: 70, fiber: 2 }, [{ label: "cup", g: 234 }]);
const egg = food("egg", "Egg, whole", { kcal: 155, protein: 12.6, choline: 294 }, [{ label: "egg", g: 50 }]);
const beans = food("beans", "Black beans, cooked", { kcal: 132, fiber: 8.7 }, [{ label: "cup", g: 172 }, { label: "half cup", g: 86 }]);
const salmon = food("salmon", "Salmon, cooked", { d: 13 }, [{ label: "fillet", g: 178 }]);
const foods = [oats, egg, beans, salmon];
const map = new Map(foods.map((f) => [f.key, f]));

const ALL = [0, 1, 2, 3, 4, 5, 6];
const plan = (over: Partial<NutritionPlan>): NutritionPlan => ({ ...emptyPlan(), ...over });
/** A whole day as one food "from the label". */
const daily = (n: Partial<Amounts>, body: NutritionPlan["body"] = null) =>
  plan({
    custom: [{ key: "c_day", name: "Day", n }],
    meals: [{ id: "m", name: "Day", time: null, days: ALL, foods: [{ food: "c_day", qty: 1, unit: "serving" }] }],
    body,
  });
const IDEAL: Amounts = {
  kcal: 2200, protein: 110, carbs: 285, fat: 69, fiber: 38, satfat: 15, sugar: 20, sodium: 1900, a: 1100, c: 140, d: 21, e: 17,
  k: 220, b1: 1.8, b2: 2.2, b3: 26, b6: 2.6, folate: 620, b12: 6, choline: 560, calcium: 1350, iron: 20, magnesium: 480,
  potassium: 4800, zinc: 14,
};
// What US adults average (docs/LEVELS.md lists the sources).
const AVERAGE: Amounts = {
  kcal: 2100, protein: 82, carbs: 245, fat: 87, fiber: 16.5, satfat: 28.5, sugar: 66, sodium: 3460, a: 650, c: 75, d: 4.7, e: 9.1,
  k: 130, b1: 1.5, b2: 2.1, b3: 26, b6: 2.2, folate: 500, b12: 4.8, choline: 340, calcium: 960, iron: 14, magnesium: 300,
  potassium: 2570, zinc: 11,
};

describe("protein and safe limits", () => {
  const pill = (key: string, n: Partial<Amounts>): Food => ({ key, name: key, grams: 1, n, portions: [{ label: "pill", g: 1 }] });
  const withPill = (n: Partial<Amounts>, day = IDEAL) => {
    const p = daily(day);
    p.meals[0].foods.push({ food: "pill", qty: 1, unit: "pill" });
    return scorePlan(p, new Map([["pill", pill("pill", n)]]), 2026)!;
  };
  it("aims for 1.6 g per kg, with weight counted up to a BMI of 27", () => {
    const body = { sex: "male", born: 1990, cm: 180, kg: 70, activity: "light" } as unknown as NonNullable<NutritionPlan["body"]>;
    expect(proteinTarget(null)).toBe(100);
    expect(proteinTarget(body)).toBeCloseTo(112, 5);
    expect(proteinTarget({ ...body, kg: 140 })).toBeCloseTo(1.6 * 27 * 1.8 ** 2, 5);
  });
  it("gives part credit below it, and never asks for more than enough", () => {
    const protein = (g: number) => scorePlan(daily({ ...IDEAL, protein: g }), new Map(), 2026)!.macros.find((l) => l.key === "protein")!;
    expect(protein(50).move).toBe("more");
    expect(protein(80).score).toBeGreaterThan(protein(50).score);
    expect(protein(150).score).toBe(1);
  });
  it("flags more than an adult should take, whatever else is on the plan", () => {
    const d = withPill({ d: 125 });
    expect(d.micros.find((l) => l.key === "d")).toMatchObject({ score: 0, move: "less", target: "100 mcg at most" });
    expect(d.fixes[0].key).toBe("d");
    expect(withPill({ d: 25 }).micros.find((l) => l.key === "d")!.score).toBe(1);
  });
  it("counts food toward a limit only where food can do harm", () => {
    // Plenty of magnesium from food is fine; the same from pills isn't.
    expect(scorePlan(daily({ ...IDEAL, magnesium: 900 }), new Map(), 2026)!.micros.find((l) => l.key === "magnesium")!.score).toBe(1);
    expect(withPill({ magnesium: 400 }).micros.find((l) => l.key === "magnesium")).toMatchObject({ score: 0, target: "350 mg at most from pills" });
  });
  it("suggests food, not pills", () => {
    expect(richestIn("d", [pill("pill", { d: 125 }), salmon], 1).map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join()).toMatch(/salmon/i);
  });
});

describe("plans", () => {
  it("averages a week, with weights by portion, gram and day", () => {
    const p = plan({
      meals: [
        { id: "a", name: "Breakfast", time: "07:30", days: ALL, foods: [{ food: "oats", qty: 1, unit: "cup" }] },
        { id: "b", name: "Eggs", time: null, days: [5], foods: [{ food: "egg", qty: 100, unit: "g" }] },
      ],
    });
    expect(averageDay(p, map).kcal).toBeCloseTo(70 * 2.34 + 155 / 7, 5);
    expect(emptyDays(p)).toEqual([]);
    expect(emptyDays({ ...p, meals: p.meals.slice(1) })).toEqual([0, 1, 2, 3, 4, 6]);
  });
  it("skips foods and portions that no longer exist", () => {
    const p = plan({ meals: [{ id: "a", name: "x", time: null, days: ALL, foods: [{ food: "gone", qty: 1, unit: "cup" }, { food: "egg", qty: 1, unit: "dozen" }] }] });
    expect(averageDay(p, map).kcal).toBe(0);
    expect(scorePlan(p, map, 2026)).toBeNull();
  });
  it("only accepts a well-formed plan", () => {
    expect(parsePlan(daily(IDEAL))).not.toBeNull();
    expect(parsePlan(null)).toBeNull();
    expect(parsePlan({ meals: [{ id: "a", name: "x", time: "25:00", days: [0], foods: [] }], custom: [], body: null })).toBeNull();
    expect(parsePlan(plan({ meals: [{ id: "a", name: "x", time: null, days: ALL, foods: [{ food: "egg", qty: -1, unit: "egg" }] }] }))).toBeNull();
  });
});

describe("the level", () => {
  const year = 2026;
  it("puts an average US diet near 50 and a plan that covers everything at 99", () => {
    expect(Math.abs(scorePlan(daily(AVERAGE), map, year)!.level - AVERAGE_DIET)).toBeLessThanOrEqual(3);
    expect(scorePlan(daily(IDEAL), map, year)!.level).toBe(99);
    expect(scorePlan(daily(IDEAL), map, year)!.fixes).toEqual([]);
  });
  it("doesn't reward eating next to nothing plus vitamins", () => {
    const s = scorePlan(daily({ ...IDEAL, kcal: 600, protein: 40, carbs: 75, fat: 16 }), map, year)!;
    expect(s.level).toBeLessThan(20);
    expect(s.fixes[0]).toMatchObject({ key: "kcal", move: "more" });
  });
  it("is low for soda and chips", () => {
    expect(scorePlan(daily({ kcal: 2100, protein: 20, carbs: 330, fat: 75, satfat: 24, sugar: 180, sodium: 3000, fiber: 6 }), map, year)!.level).toBeLessThan(15);
  });
  it("counts calories only when it knows your size, and never under 18", () => {
    const body = { kg: 80, cm: 180, born: 1990, activity: 1 };
    // 10·80 + 6.25·180 − 5·36 − 78 = 1667, × 1.4 = 2334.
    expect(calorieRange(body, year)).toEqual({ low: 1850, high: 2700 });
    expect(calorieRange({ ...body, born: 2010 }, year)).toBeNull();
    expect(calorieRange(null, year)).toBeNull();
    expect(scorePlan(daily(IDEAL), map, year)!.energy).toBeNull();
    const half = Object.fromEntries(Object.entries(IDEAL).map(([k, v]) => [k, v / 2])) as Amounts;
    const s = scorePlan(daily(half, body), map, year)!;
    expect(s.energy).toMatchObject({ move: "more" });
    expect(s.level).toBeLessThan(scorePlan(daily(IDEAL, body), map, year)!.level);
  });
  it("never suggests a range under 1,200 calories", () => {
    expect(calorieRange({ kg: 40, cm: 145, born: 1945, activity: 0 }, year)!.low).toBe(1200);
  });
  it("names what would raise it most", () => {
    const s = scorePlan(daily({ ...IDEAL, sodium: 4600, d: 10 }), map, year)!;
    expect(s.fixes.map((f) => [f.key, f.move])).toEqual([["sodium", "less"], ["d", "more"]]);
  });
  it("uses days followed once three are marked", () => {
    expect(swapScore([true, true, true, true, false])).toBe(1);
    expect(swapScore([true, true, true, false, false])).toBe(0.75);
    expect(swapScore([false, false, false, false, false])).toBe(0.5);
    expect(levelFollowed(80, 0, 0)).toBe(80);
    expect(levelFollowed(80, 0, 2)).toBe(80);
    expect(levelFollowed(80, 7, 14)).toBe(65);
    expect(levelFollowed(80, 14, 14)).toBe(80);
    // A plan worse than average isn't improved by skipping it.
    expect(levelFollowed(30, 0, 7)).toBe(30);
  });
});

describe("finding foods", () => {
  it("matches the start of every word, plurals too", () => {
    expect(searchFoods(foods, "bean").map((f) => f.key)).toEqual(["beans"]);
    expect(searchFoods(foods, "eggs").map((f) => f.key)).toEqual(["egg"]);
    expect(searchFoods(foods, "cooked sal").map((f) => f.key)).toEqual(["salmon"]);
    expect(searchFoods(foods, "  ")).toEqual([]);
  });
  it("lists the best sources per usual portion", () => {
    expect(richestIn("fiber", foods, 2)).toEqual(["black beans", "oatmeal"]);
  });
});

describe("plans as text", () => {
  let n = 0;
  const id = () => `m${n++}`;
  it("reads what an assistant would write back", () => {
    const { meals, missed } = parsePlanText(
      "**Breakfast**, 7:30 am, every day\n- 1 cup Oatmeal, cooked\n- 2 eggs\n\nDinner (6 pm), Mon-Fri:\n* 150 g of salmon, cooked\n* 1/2 cup black beans\n* 1 unicorn steak",
      foods,
      id
    );
    expect(meals.map(({ name, time, days }) => ({ name, time, days }))).toEqual([
      { name: "Breakfast", time: "07:30", days: ALL },
      { name: "Dinner", time: "18:00", days: [0, 1, 2, 3, 4] },
    ]);
    expect(meals[0].foods).toEqual([{ food: "oats", qty: 1, unit: "cup" }, { food: "egg", qty: 2, unit: "egg" }]);
    expect(meals[1].foods).toEqual([{ food: "salmon", qty: 150, unit: "g" }, { food: "beans", qty: 0.5, unit: "cup" }]);
    expect(missed).toEqual({ [meals[1].id]: ["1 unicorn steak"] });
  });
  it("round-trips", () => {
    const text = "Lunch, 12:30, Mon Wed\n2 half cup Black beans, cooked\n80 g Egg, whole";
    expect(planToText(parsePlanText(text, foods, id).meals, map)).toBe(text);
  });
});

describe("the real food list", () => {
  const all = [...FOODS.values()];
  const read = (line: string) => {
    const f = parsePlanText(line, all, () => "m").meals[0]?.foods[0];
    return f ? `${Math.round(f.qty * 100) / 100} ${f.unit} ${FOODS.get(f.food)!.name}` : null;
  };
  it("knows foods by what people call them", () => {
    expect(read("40 g dry rolled oats")).toBe("40 g Oats, dry");
    expect(read("6 oz grilled boneless skinless chicken breast")).toBe("6 ounce Chicken breast, cooked");
    expect(read("1 cup steamed broccoli")).toBe("1 cup Broccoli, cooked");
    expect(read("1 cup raw spinach")).toBe("1 cup Spinach, raw");
    expect(read("1 cup rice")).toBe("1 cup White rice, cooked");
    expect(read("1 tbsp olive oil")).toBe("1 tablespoon Olive oil");
  });
  it("takes weights from before cooking", () => {
    // Never one whose name has something they didn't say: "salad" isn't potato salad.
    for (const unsure of ["1 cup salad", "1 cup beans", "1 cup cooked beans", "1 tortilla", "1 cup soup", "1 slice bread", "1 cup cereal"]) expect(read(unsure), unsure).toBeNull();
    expect(read("1 cup cooked rice")).toBe("1 cup White rice, cooked");
    expect(read("1 cup rice, cooked")).toBe("1 cup White rice, cooked");
    expect(read("1 cup cooked oats")).toBe("1 cup Oatmeal, cooked");
    expect(read("200 g potatoes")).toBe("200 g Potato, boiled");
    expect(read("1 cup corn")).toBe("1 cup Corn, cooked");
    expect(read("2 hard boiled eggs")).toBe("2 egg Egg, whole");
    // Ounces and pounds of anything, cups of what comes by the half, and one of something.
    expect(read("5 oz tofu")).toBe("142 g Tofu, firm");
    expect(read("1 lb raw chicken breast")).toBe("454 g raw Chicken breast, cooked");
    expect(read("1 cup granola")).toBe("2 half cup Granola");
    expect(read("1 avocado")).toBe("1 avocado Avocado");
    expect(read("200 g raw chicken breast")).toBe("200 g raw Chicken breast, cooked");
    expect(read("200 g chicken breast (raw)")).toBe("200 g raw Chicken breast, cooked");
    expect(read("8 oz salmon, raw")).toBe("8 ounce raw Salmon, cooked");
    expect(read("75 g dry pasta")).toBe("75 g dry Pasta, cooked");
    expect(read("1/4 cup dry rice")).toBe("0.25 cup dry White rice, cooked");
    const g = (key: string, unit: string) => FOODS.get(key)!.portions.find((p) => p.label === unit)?.g;
    expect(g("chicken_breast_cooked", "g raw")).toBe(0.75);
    // A pound of dry pasta is a bit over two pounds cooked; rice nearly triples.
    expect(g("pasta_cooked", "g dry")).toBeCloseTo(2.3, 1);
    expect(g("white_rice_cooked", "g dry")).toBeCloseTo(2.8, 1);
    for (const k of ["green_beans_cooked", "cauliflower_rice_cooked", "broccoli_cooked"]) expect(FOODS.get(k)!.portions.some((p) => / (raw|dry)$/.test(p.label))).toBe(false);
  });
  it("keeps the time out of a meal's name", () => {
    expect(parsePlanText("Lunch 12:30\n2 eggs\nMeal 2 at 6 pm\n2 eggs", all, () => "m").meals.map((m) => [m.name, m.time])).toEqual([["Lunch", "12:30"], ["Meal 2", "18:00"]]);
  });
  it("offers the closest foods for the rest", () => {
    expect(closest("2 almond flour tortillas", all).length).toBeGreaterThan(0);
    expect(closest("1 unicorn steak", all).every((f) => f.name.startsWith("Steak"))).toBe(true);
    expect(asFood("150 g mystery steak", FOODS.get("steak_sirloin_cooked")!)).toEqual({ food: "steak_sirloin_cooked", qty: 150, unit: "g" });
    expect(searchFoods(all, "dry rolled oats")[0].name).toBe("Oats, dry");
  });
  const level = (text: string) => {
    let i = 0;
    const { meals, missed } = parsePlanText(text, [...FOODS.values()], () => `m${i++}`);
    expect(missed).toEqual({});
    return scorePlan({ ...emptyPlan(), meals }, FOODS, 2026)!.level;
  };
  it("has amounts that add up", () => {
    expect(FOODS.size).toBeGreaterThan(650);
    for (const f of FOODS.values()) {
      const { kcal = 0, protein = 0, carbs = 0, fat = 0, fiber = 0 } = f.n;
      // Alcohol has its own calories; spices, cocoa and algae count for less than 4 a gram.
      if (kcal <= 40 || /wine|beer|liquor|margarita|cinnamon|black pepper|cocoa powder|spirulina/i.test(f.name)) continue;
      const low = 4 * protein + 4 * (carbs - fiber) + 9 * fat;
      const off = kcal < low ? low - kcal : Math.max(0, kcal - low - 4 * fiber);
      expect(off / kcal, f.name).toBeLessThan(0.3);
    }
  });
  it("has the foods and pills asked for", () => {
    for (const k of ["extra_virgin_olive_oil", "apple_cider_vinegar", "vitamin_d_supplement_1_000_iu"]) expect(FOODS.has(k), k).toBe(true);
  });
  it("tells a balanced week from an ordinary and a poor one", () => {
    const good = level(
      "Every day\nBreakfast 7:00\n1.5 cup Oatmeal, cooked\n1 cup Blueberries\n1 cup Milk, 1%\n30 g Walnuts\nLunch 12:00\n2 cup Spinach, raw\n110 g Salmon, cooked\n1 cup Quinoa, cooked\n1 cup Black beans, cooked\n14 g Olive oil\nSnack 15:00\n200 g Greek yogurt, plain\n1 Apple\n30 g Almonds\nDinner 18:00\n140 g Chicken breast, cooked\n1.5 cup Broccoli, cooked\n150 g Sweet potato, baked"
    );
    const ordinary = level(
      "Every day\nBreakfast 7:00\n60 g Corn flakes\n1 cup Milk, 2%\n1 cup Orange juice\nLunch 12:00\n60 g Ham, deli\n60 g Bread, white\n30 g Potato chips\n1 Apple\nDinner 18:00\n120 g Ground beef, 80% lean, cooked\n200 g Pasta, cooked\n120 g Pasta sauce\n100 g Green beans, cooked\n130 g Ice cream"
    );
    const poor = level(
      "Every day\nBreakfast 7:00\n2 Donut\n350 g Cola\nLunch 12:00\n1 Cheeseburger\n140 g French fries\n470 g Cola\nDinner 18:00\n320 g Pizza, pepperoni\n130 g Ice cream"
    );
    expect(good).toBeGreaterThan(80);
    expect(ordinary).toBeGreaterThan(45);
    expect(ordinary).toBeLessThan(70);
    expect(poor).toBeLessThan(35);
  });
});

describe("several plans", () => {
  const starts = [
    { day: "2027-01-10", planId: "b" },
    { day: "2026-12-01", planId: "a" },
    { day: "2027-02-01", planId: "a" },
  ];
  it("turns the days plans were started into stretches, newest first", () => {
    expect(stretchesOf(starts)).toEqual([
      { planId: "a", from: "2027-02-01", to: null },
      { planId: "b", from: "2027-01-10", to: "2027-01-31" },
      { planId: "a", from: "2026-12-01", to: "2027-01-09" },
    ]);
    expect(stretchesOf([])).toEqual([]);
  });
  it("doesn't count starting the same plan again", () => {
    expect(stretchesOf([{ day: "2027-01-01", planId: "a" }, { day: "2027-01-05", planId: "a" }])).toEqual([{ planId: "a", from: "2027-01-01", to: null }]);
  });
  it("counts only the days of that stretch", () => {
    const days = [
      { day: "2027-01-09", score: 1, swap: null },
      { day: "2027-01-10", score: 0.5, swap: null },
      { day: "2027-01-31", score: 1, swap: null },
      { day: "2027-02-01", score: 0, swap: null },
    ];
    expect(followedIn(days, "2027-01-10", "2027-01-31")).toEqual({ followed: 1.5, marked: 2 });
    expect(followedIn(days, "2027-02-01", null)).toEqual({ followed: 0, marked: 1 });
  });
  it("names the next one without repeating a name", () => {
    expect(nextPlanName([])).toBe("Plan 1");
    expect(nextPlanName(["Plan 1"])).toBe("Plan 2");
    expect(nextPlanName(["Plan 1", "plan 3"])).toBe("Plan 4");
  });
});
