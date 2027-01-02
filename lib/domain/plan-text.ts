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

// Words that don't change which food it is, and the ones that say it was cooked.
const COOKED = /\b(hard[- ]?boiled|soft[- ]?boiled|grilled|baked|roasted|steamed|boiled|stir[- ]?fried|saut[eé]ed|pan[- ]?seared|broiled|microwaved)\b/gi;
const PLAIN = /\b(boneless|skinless|rolled|old[- ]fashioned|steel[- ]cut|extra[- ]virgin|fresh|organic|large|medium|small|chopped|sliced|diced|shredded)\b/gi;
const BEFORE = /[,(]?\s*\b(raw|uncooked|dry|dried)\b\)?/i;
/** What people write for it. */
const CALLED: Record<string, string> = {
  rice: "white rice, cooked",
  chicken: "chicken breast, cooked",
  turkey: "turkey breast, cooked",
  beef: "ground beef, 80% lean, cooked",
  oats: "oats, dry",
  "cooked oats": "oatmeal, cooked",
  "oats, cooked": "oatmeal, cooked",
  tuna: "tuna, canned in water",
  lettuce: "romaine lettuce",
  cheddar: "cheddar cheese",
  vegetables: "mixed vegetables, cooked",
  veggies: "mixed vegetables, cooked",
  "whey protein": "whey protein powder",
  "protein powder": "whey protein powder",
};
const SHORT: Array<[RegExp, string]> = [[/^(oz|ozs|ounces)\b\.?/i, "ounce"], [/^(tbsp|tbs|tablespoons)\b\.?/i, "tablespoon"], [/^(tsp|teaspoons)\b\.?/i, "teaspoon"], [/^glass(es)?\b/i, "cup"]];
const stem = (w: string) => w.replace(/(?<=o|ch|sh|ss)es$|(?<!s)s$/, "");
const wordsIn = (s: string) => s.toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean).map(stem);
/** Weighed in something else: grams in one. */
const WEIGHTS: Array<[RegExp, number]> = [[/^ounces?\s+(?:of\s+)?/i, 28.35], [/^(?:lbs?|pounds?)\b\.?\s*(?:of\s+)?/i, 453.6]];
const PARTS: Record<string, number> = { "half cup": 2, "quarter cup": 4 };

function parseLine(text: string, foods: Food[]): PlanFood | null {
  const m = text.match(/^(\d+\s*\/\s*\d+|\d*\.?\d+)\s*(.+)$/);
  if (!m) return null;
  const qty = parseQty(m[1].replace(/\s/g, ""));
  if (!(qty > 0) || qty > 10000) return null;
  const rest = SHORT.reduce((s, [re, to]) => s.replace(re, to), m[2].trim());
  const grams = rest.match(/^(?:g|grams?)\s+(?:of\s+)?(.+)$/i);
  const exact = (s: string) => foods.find((f) => f.name.toLowerCase() === s);
  // Every word has to be in the name, and everything before its comma has to be said: "salad" isn't
  // potato salad. Close isn't good enough to choose for them.
  const whole = (s: string, fits: (f: Food) => boolean) => {
    const said = wordsIn(s);
    return searchFoods(foods, said.join(" "), foods.length).find(
      (f) => fits(f) && said.every((w) => f.name.toLowerCase().includes(w)) && wordsIn(f.name.split(",")[0]).every((w) => said.includes(w))
    );
  };
  const find = (s: string, fits: (f: Food) => boolean = () => true) => {
    const said = s.trim().toLowerCase();
    const name = said.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    const plain = name.replace(COOKED, " ").replace(PLAIN, " ").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
    const called = CALLED[plain] ?? CALLED[plain.replace(/,?\s*\bcooked\b,?\s*/, " ").trim()];
    return (
      exact(said) ?? exact(called ?? "") ?? whole(name, fits) ?? (name.search(COOKED) >= 0 ? whole(`${plain} cooked`, fits) : undefined) ?? (plain && plain !== name ? whole(plain, fits) : undefined)
    );
  };
  // They said raw or dry, and this one is the cooked food: that's further down.
  const weighedFirst = (f: Food) => BEFORE.test(rest) && !BEFORE.test(f.name) && f.portions.some((p) => / (raw|dry)$/.test(p.label));
  if (grams) {
    const food = find(grams[1], (f) => f.grams === 100);
    if (food && food.grams === 100 && !weighedFirst(food)) return { food: food.key, qty, unit: "g" };
    if (!BEFORE.test(rest)) return null;
  }
  // The longest portion name that starts the line wins: "half cup" before "half".
  const units = [...new Set(foods.flatMap((f) => f.portions.map((p) => p.label)))].sort((a, b) => b.length - a.length);
  for (const unit of units) {
    const u = rest.match(new RegExp(`^${unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:e?s)?\\s+(?:of\\s+)?(.+)$`, "i"));
    const food = u && find(u[1], (f) => f.portions.some((p) => p.label === unit));
    if (food && food.portions.some((p) => p.label === unit) && (/ (raw|dry)$/.test(unit) || !weighedFirst(food))) return { food: food.key, qty, unit };
  }
  // "150 g chicken breast, raw": said at the end, or in brackets.
  const before = rest.match(BEFORE);
  if (before) {
    const [unit, ...words] = rest.replace(BEFORE, " ").replace(/^grams?\b/i, "g").trim().split(/\s+/);
    const food = find(words.join(" ").replace(/^of\s+/i, ""));
    const label = `${unit.toLowerCase().replace(/s$/, "")} ${/raw|uncooked/i.test(before[1]) ? "raw" : "dry"}`;
    const portion = food?.portions.find((p) => p.label === label || (p.label.split(" ")[0] === label.split(" ")[0] && / (raw|dry)$/.test(p.label)));
    if (food && portion) return { food: food.key, qty, unit: portion.label };
  }
  for (const [re, each] of WEIGHTS) {
    if (!re.test(rest)) continue;
    const name = rest.replace(re, "");
    const weighed = (f: Food) => f.grams === 100;
    const food = find(name, weighed) ?? (before ? find(name.replace(BEFORE, " "), weighed) : undefined);
    const unit = food && (weighedFirst(food) ? food.portions.find((p) => /^g (raw|dry)$/.test(p.label))?.label : food.grams === 100 ? "g" : undefined);
    if (food && unit) return { food: food.key, qty: Math.round(qty * each), unit };
  }
  for (const [label, times] of Object.entries(PARTS)) {
    const food = /^cups?\s/i.test(rest) ? find(rest.replace(/^cups?\s+(?:of\s+)?/i, ""), (f) => f.portions.some((p) => p.label === label)) : undefined;
    if (food?.portions.some((p) => p.label === label)) return { food: food.key, qty: qty * times, unit: label };
  }
  // "2 eggs", "1 avocado": counted in what it's called.
  const counted = (f: Food) => f.portions.find((p) => f.name.toLowerCase().startsWith(p.label));
  const food = find(rest, (f) => counted(f) !== undefined) ?? find(rest);
  return food ? { food: food.key, qty, unit: (counted(food) ?? food.portions[0]).label } : null;
}

/** A line that wasn't matched, as a food they picked for it: with its own amount where that fits. */
export function asFood(line: string, food: Food): PlanFood {
  const m = line.match(/^(\d+\s*\/\s*\d+|\d*\.?\d+)\s*(.*)$/);
  const qty = m ? parseQty(m[1].replace(/\s/g, "")) : 1;
  const rest = SHORT.reduce((s, [re, to]) => s.replace(re, to), m?.[2] ?? "").toLowerCase();
  const ok = qty > 0 && qty <= 10000;
  if (ok && /^g(rams?)?\b/.test(rest) && food.grams === 100) return { food: food.key, qty, unit: "g" };
  const own = food.portions.find((p) => rest.startsWith(p.label));
  return { food: food.key, qty: ok && (own || qty <= 12) ? qty : 1, unit: (own ?? food.portions[0]).label };
}
/** The closest foods to a line that wasn't matched. */
export const closest = (line: string, foods: Food[], max = 4): Food[] => {
  const words = line.toLowerCase().replace(/^[\d\s./]+/, "").replace(/\([^)]*\)/g, " ").split(/[^a-z%]+/).filter((w) => w.length > 2 && !/^(ounces?|grams?|cups?|tbsp|tsp|tablespoons?|teaspoons?|slices?|with|and|the)$/.test(w));
  // The food itself is usually the last word: "almond flour tortilla".
  for (const q of [words.join(" "), ...[...words].reverse()]) {
    const hits = q ? searchFoods(foods, q, foods.length) : [];
    if (!hits.length) continue;
    // "Beans" is more likely black beans than bean sprouts. The list has the usual ones first.
    const last = wordsIn(q).at(-1);
    const same = foods.filter((f) => hits.includes(f) && wordsIn(f.name.split(",")[0]).at(-1) === last);
    return [...new Set([...same, ...hits])].slice(0, max);
  }
  return [];
};

/** Lines that start with a number are foods; other lines start a meal. `missed` = the lines that
 *  weren't matched, by the meal they were under. */
export function parsePlanText(text: string, foods: Food[], newId: () => string): { meals: Meal[]; missed: Record<string, string[]> } {
  const meals: Meal[] = [];
  const missed: Record<string, string[]> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s>*•#-]+/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;
    if (/^[\d.]/.test(line)) {
      const food = parseLine(line, foods);
      if (meals.length === 0) meals.push({ id: newId(), name: "Meal", time: null, days: EVERY_DAY, foods: [] });
      const meal = meals[meals.length - 1];
      if (food) meal.foods.push(food);
      else (missed[meal.id] ??= []).push(line.slice(0, 200));
    } else if (line.length <= 80 && !line.startsWith("```")) {
      const name = line.replace(/\b(\d{1,2}:\d{2}|\d{1,2}\s*[ap]m\b).*$/i, "").split(/[,:(–]/)[0].replace(/\s+(at|-)\s*$/i, "").trim().slice(0, 60) || "Meal";
      if (name) meals.push({ id: newId(), name, time: parseTime(line), days: parseDays(line.slice(name.length)), foods: [] });
    }
  }
  return { meals: meals.filter((m) => m.foods.length > 0 || missed[m.id]), missed };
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

Rules: a line without a number starts a meal (name, time, days). Every food line is an amount, a unit and a food name copied exactly from this list. The units each food allows are in brackets; "g" works too, except for pills, powders and bars. Amounts are for cooked food; for what I weigh before cooking, write "g raw", "g dry" or "cup dry" as the unit. If something isn't on the list, use the closest foods it's made of.

${foods.map((f) => `${f.name} [${f.portions.filter((p) => !/ (raw|dry)$/.test(p.label)).map((p) => p.label).join(", ")}]`).join("\n")}`;
