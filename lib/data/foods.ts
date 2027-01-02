// About 700 foods and supplements with USDA and Health Canada amounts (built by
// scripts/build-foods.mjs). ~110 KB, so in the browser only the plan editor loads it.

import { beforeCooking, foodFromRow, levelFollowed, richestIn, scorePlan, type Food, type FoodRow, type NutritionPlan, type PlanScore } from "@/lib/domain/nutrition";

import rows from "./foods.json";

export const FOODS: Map<string, Food> = new Map((rows as FoodRow[]).map((r) => {
  const f = foodFromRow(r);
  return [r[0], { ...f, portions: [...f.portions, ...beforeCooking(f)] }];
}));

export type PlanResult = PlanScore & {
  /** After days on and off the plan. */
  now: number;
  /** For each of the first fixes that need more of something: where to get it. */
  sources: string[][];
};
export const FIXES_SHOWN = 3;

export function planResult(
  plan: NutritionPlan | null,
  followed: { followed: number; marked: number },
  today: string
): PlanResult | null {
  const s = plan && scorePlan(plan, FOODS, Number(today.slice(0, 4)));
  if (!s) return null;
  return {
    ...s,
    now: levelFollowed(s.level, followed.followed, followed.marked),
    sources: s.fixes
      .slice(0, FIXES_SHOWN)
      .map((f) => (f.move === "more" && f.key !== "kcal" && f.key !== "carbs" && f.key !== "fat" ? richestIn(f.key, FOODS.values()) : [])),
  };
}
