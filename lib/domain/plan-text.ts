// ---------------------------------------------------------------------------
// A food plan as plain text, so it can be written by hand, pasted from notes, or
// drafted with any AI assistant and pasted in. Pure + tested.
//
//   Breakfast, 07:30, every day
//   1 cup Oatmeal, cooked
//   150 g Chicken breast, cooked
// ---------------------------------------------------------------------------

import { searchFoods, type Food, type Meal, type PlanFood } from "./nutrition";

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export const daysLabel = (days: number[]): string =>
  days.length === 7
    ? "every day"
    : days.join() === "0,1,2,3,4"
      ? "weekdays"
      : days.join() === "5,6"
        ? "weekends"
        : days.map((d) => DAY_NAMES[d]).join(" ");

function parseDays(s: string): number[] {
  const t = s.toLowerCase();
  if (/weekday/.test(t)) return [0, 1, 2, 3, 4];
  if (/weekend/.test(t)) return [5, 6];
  const range = t.match(/\b(mon|tue|wed|thu|fri|sat|sun)\w*\s*(?:-|–|to|through)\s*(mon|tue|wed|thu|fri|sat|sun)/);
  const at = (x: string) => DAY_NAMES.findIndex((d) => d.toLowerCase() === x);
  if (range) {
    const [a, b] = [at(range[1]), at(range[2])];
    return EVERY_DAY.filter((d) => (a <= b ? d >= a && d <= b : d >= a || d <= b));
  }
  const days = EVERY_DAY.filter((d) => new RegExp(`\\b${DAY_NAMES[d].toLowerCase()}`).test(t));
  return days.length ? days : EVERY_DAY;
}

function parseTime(s: string): string | null {
  const m = s.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/i) ?? s.match(/\b(\d{1,2})()\s*(am|pm)\b/i);
  if (!m) return null;
  let h = Number(m[1]) % (m[3] ? 12 : 24);
  if (m[3]?.toLowerCase() === "pm") h += 12;
  return Number(m[2] || 0) < 60 ? `${String(h).padStart(2, "0")}:${m[2] || "00"}` : null;
}

function parseQty(s: string): number {
  const [a, b] = s.split("/").map(Number);
  return b ? a / b : a;
}

function parseLine(text: string, foods: Food[]): PlanFood | null {
  const m = text.match(/^(\d+\s*\/\s*\d+|\d*\.?\d+)\s*(.+)$/);
  if (!m) return null;
  const qty = parseQty(m[1].replace(/\s/g, ""));
  if (!(qty > 0) || qty > 10000) return null;
  const rest = m[2].trim();
  const grams = rest.match(/^(?:g|grams?)\s+(?:of\s+)?(.+)$/i);
  const find = (s: string) =>
    foods.find((f) => f.name.toLowerCase() === s.trim().toLowerCase()) ?? searchFoods(foods, s.replace(/\([^)]*\)/g, ""), 1)[0];
  if (grams) {
    const food = find(grams[1]);
    return food && food.grams === 100 ? { food: food.key, qty, unit: "g" } : null;
  }
  // The longest portion name that starts the line wins: "half cup" before "half".
  const units = [...new Set(foods.flatMap((f) => f.portions.map((p) => p.label)))].sort((a, b) => b.length - a.length);
  for (const unit of units) {
    const u = rest.match(new RegExp(`^${unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:e?s)?\\s+(?:of\\s+)?(.+)$`, "i"));
    const food = u && find(u[1]);
    if (food && food.portions.some((p) => p.label === unit)) return { food: food.key, qty, unit };
  }
  const food = find(rest);
  return food ? { food: food.key, qty, unit: food.portions[0].label } : null;
}

/** Lines that start with a number are foods; other lines start a meal. */
export function parsePlanText(text: string, foods: Food[], newId: () => string): { meals: Meal[]; missed: string[] } {
  const meals: Meal[] = [];
  const missed: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s>*•#-]+/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;
    if (/^[\d.]/.test(line)) {
      const food = parseLine(line, foods);
      if (!food) missed.push(line);
      else {
        if (meals.length === 0) meals.push({ id: newId(), name: "Meal", time: null, days: EVERY_DAY, foods: [] });
        meals[meals.length - 1].foods.push(food);
      }
    } else if (line.length <= 80 && !line.startsWith("```")) {
      const name = line.split(/[,:(–]/)[0].trim().slice(0, 60);
      if (name) meals.push({ id: newId(), name, time: parseTime(line), days: parseDays(line.slice(name.length)), foods: [] });
    }
  }
  return { meals: meals.filter((m) => m.foods.length > 0), missed };
}

export function planToText(meals: Meal[], foods: Map<string, Food>): string {
  return meals
    .map((m) =>
      [
        [m.name, m.time, daysLabel(m.days)].filter(Boolean).join(", "),
        ...m.foods.map((f) => `${Math.round(f.qty * 100) / 100} ${f.unit} ${foods.get(f.food)?.name ?? f.food}`),
      ].join("\n")
    )
    .join("\n\n");
}

/** What to paste into any AI assistant. Nothing about the person is in it. */
export const planInstructions = (foods: Food[]): string =>
  `Help me write down what I eat in a normal week. Ask me about each meal, with amounts, then answer with ONLY the plan in this format:

Breakfast, 07:30, every day
1 cup Oatmeal, cooked
2 egg Egg, whole

Lunch, 12:30, Mon Tue Wed Thu Fri
150 g Chicken breast, cooked

Rules: a line without a number starts a meal (name, time, days). Every food line is an amount, a unit and a food name copied exactly from this list. The units each food allows are in brackets; "g" works too, except for pills, powders and bars. If something isn't on the list, use the closest foods it's made of.

${foods.map((f) => `${f.name} [${f.portions.map((p) => p.label).join(", ")}]`).join("\n")}`;
