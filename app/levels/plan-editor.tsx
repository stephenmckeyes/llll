"use client";

// Writing a week's food plan: meals with a time and days, foods with amounts. The
// level at the bottom follows along. Can also be pasted as text (plan-text.ts),
// which is how an AI assistant can do the typing.

import { useMemo, useState } from "react";

import { deleteFoodPlan, saveFoodPlan } from "@/app/actions/health";
import { FOODS } from "@/lib/data/foods";
import {
  ACTIVITY,
  MICROS,
  PLAN_LIMITS,
  PLAN_NAME,
  amountsOf,
  emptyPlan,
  hasFood,
  planFoods,
  scorePlan,
  searchFoods,
  type Body,
  type CustomFood,
  type Food,
  type FoodPlan,
  type Meal,
  type Nutrient,
  type NutritionPlan,
  type PlanFood,
} from "@/lib/domain/nutrition";
import { DAY_NAMES, asFood, closest, parsePlanText, planInstructions } from "@/lib/domain/plan-text";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import { scrollToTop } from "@/lib/ui/scroll-to-top";

import { box, card, primary, quiet, secondary, useSave } from "./health-shared";

const newId = () => crypto.randomUUID().slice(0, 13);
const PRESETS = [
  { name: "Breakfast", time: "07:30" },
  { name: "Lunch", time: "12:30" },
  { name: "Dinner", time: "18:30" },
  { name: "Snack", time: null },
];
const newMeal = (p: { name: string; time: string | null }): Meal => ({ id: newId(), ...p, days: [0, 1, 2, 3, 4, 5, 6], foods: [] });
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export default function PlanEditor({
  saved,
  from,
  name: suggested,
  only,
  todayStr,
  onClose,
  onSaved,
}: {
  /** The one being changed, or null for a new one. */
  saved: FoodPlan | null;
  /** For a new one: what it can start from. Their size and their own foods come along either way. */
  from: FoodPlan | null;
  name: string;
  /** The only one they have: nothing to tell it apart from, and it can't go. */
  only: boolean;
  todayStr: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(saved?.name ?? suggested);
  const [plan, setPlan] = useState<NutritionPlan>(
    () => saved?.plan ?? { ...emptyPlan(), body: from?.plan.body ?? null, custom: from?.plan.custom ?? [], meals: PRESETS.slice(0, 3).map(newMeal) }
  );
  const [pasting, setPasting] = useState(false);
  // Lines of a pasted plan that matched no food, by the meal they were under.
  const [missed, setMissed] = useState<Record<string, string[]>>({});
  const { save, pending, alert } = useSave();
  const foods = useMemo(() => planFoods({ ...plan, meals: [] }, FOODS), [plan]);
  const score = useMemo(() => scorePlan(plan, FOODS, Number(todayStr.slice(0, 4))), [plan, todayStr]);
  const setMeal = (id: string, m: Partial<Meal>) =>
    setPlan((p) => ({ ...p, meals: p.meals.map((x) => (x.id === id ? { ...x, ...m } : x)) }));

  return (
    <div className="flex flex-col gap-4">
      {(from || !only) && (
        <input
          aria-label="Name of the plan"
          value={name}
          maxLength={PLAN_NAME}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => !name.trim() && setName(saved?.name ?? suggested)}
          className={`${box} text-lg font-medium sm:text-lg`}
        />
      )}
      {from && !hasFood(plan) && (
        <button
          type="button"
          onClick={() => setPlan((p) => ({ ...p, meals: from.plan.meals.map((m) => ({ ...m, id: newId() })) }))}
          className={`${secondary} max-w-full self-start truncate`}
        >
          Start from a copy of {from.name}
        </button>
      )}
      {pasting ? (
        <PasteCard
          left={Object.values(missed).flat().length}
          onClose={() => setPasting(false)}
          onAdd={(meals, left) => {
            // Replaces the empty starter meals, adds to anything already filled in.
            setPlan((p) => ({ ...p, meals: [...p.meals.filter((m) => m.foods.length > 0 || missed[m.id]?.length), ...meals] }));
            setMissed((x) => ({ ...x, ...left }));
          }}
        />
      ) : (
        <button type="button" onClick={() => setPasting(true)} className={`${secondary} self-start`}>
          Paste a plan, or have your AI write it
        </button>
      )}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Amounts are for cooked food. If you weigh it first, pick g raw or g dry.
      </p>
      {plan.meals.map((m) => (
        <MealCard
          key={m.id}
          meal={m}
          foods={foods}
          missed={missed[m.id] ?? []}
          onMissed={(list) => setMissed((x) => ({ ...x, [m.id]: list }))}
          onChange={(x) => setMeal(m.id, x)}
          onCustom={(c) => setPlan((p) => ({ ...p, custom: [...p.custom, c].slice(-PLAN_LIMITS.custom) }))}
          onCopy={() => setPlan((p) => ({ ...p, meals: p.meals.flatMap((x) => (x.id === m.id ? [x, { ...m, id: newId() }] : [x])) }))}
          onRemove={() => setPlan((p) => ({ ...p, meals: p.meals.filter((x) => x.id !== m.id) }))}
        />
      ))}
      {plan.meals.length < PLAN_LIMITS.meals && (
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.name} type="button" onClick={() => setPlan((x) => ({ ...x, meals: [...x.meals, newMeal(p)] }))} className={secondary}>
              + {p.name}
            </button>
          ))}
        </div>
      )}
      <BodyCard body={plan.body} year={Number(todayStr.slice(0, 4))} onChange={(body) => setPlan((p) => ({ ...p, body }))} />
      {saved && !only && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Delete ${saved.name}? It also goes from your level over time.`))
              save(
                () => deleteFoodPlan(saved.id),
                () => {
                  onClose();
                  scrollToTop();
                }
              );
          }}
          className={`${quiet} -ml-2 self-start`}
        >
          Delete this plan
        </button>
      )}
      <div className="sticky bottom-0 z-20 -mx-6 flex flex-wrap items-center justify-between gap-x-3 border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <p aria-live="polite" className="text-sm">
          {score ? (
            <>
              Level <span className="text-lg font-semibold tabular-nums">{score.level}</span>
              <span className="block text-xs tabular-nums text-zinc-500">
                {Math.round(score.day.kcal).toLocaleString("en-US")} calories a day
              </span>
            </>
          ) : (
            <span className="text-zinc-500">Add a food to see a level</span>
          )}
        </p>
        <span className="flex items-center gap-1">
          <button type="button" onClick={onClose} className={quiet}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !hasFood(plan)}
            onClick={() =>
              save(async () => {
                const r = await saveFoodPlan(todayStr, { id: saved?.id ?? null, name, plan: { ...plan, meals: plan.meals.filter((m) => m.foods.length > 0) } });
                if ("ok" in r) {
                  onSaved(r.id);
                  scrollToTop();
                }
                return r;
              })
            }
            className={primary}
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </span>
        {alert}
      </div>
    </div>
  );
}

function MealCard({
  meal,
  foods,
  missed,
  onMissed,
  onChange,
  onCustom,
  onCopy,
  onRemove,
}: {
  meal: Meal;
  foods: Map<string, Food>;
  missed: string[];
  onMissed: (left: string[]) => void;
  onChange: (m: Partial<Meal>) => void;
  onCustom: (c: CustomFood) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const setFood = (i: number, f: Partial<PlanFood>) => onChange({ foods: meal.foods.map((x, j) => (j === i ? { ...x, ...f } : x)) });
  const kcal = meal.foods.reduce((a, f) => a + (amountsOf(f, foods)?.kcal ?? 0), 0);
  return (
    <section className={card} aria-label={meal.name}>
      <div className="flex gap-2">
        <input
          aria-label="Meal name"
          value={meal.name}
          maxLength={60}
          onChange={(e) => onChange({ name: e.target.value })}
          onBlur={() => !meal.name.trim() && onChange({ name: "Meal" })}
          className={`${box} min-w-0 flex-1 font-medium`}
        />
        <input
          aria-label="Meal time"
          type="time"
          value={meal.time ?? ""}
          onChange={(e) => onChange({ time: e.target.value || null })}
          className={box}
        />
      </div>
      <div className="flex gap-1">
        {DAY_NAMES.map((d, i) => {
          const on = meal.days.includes(i);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={d}
              onClick={() => {
                const days = on ? meal.days.filter((x) => x !== i) : [...meal.days, i].sort();
                if (days.length) onChange({ days });
              }}
              className={`min-h-11 flex-1 rounded-md border text-sm font-medium ${
                on
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-500 dark:border-zinc-700"
              }`}
            >
              {d.charAt(0)}
            </button>
          );
        })}
      </div>
      {meal.foods.length > 0 && (
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {meal.foods.map((f, i) => (
            <FoodLine
              key={`${f.food}:${i}`}
              line={f}
              food={foods.get(f.food)}
              kcal={amountsOf(f, foods)?.kcal ?? null}
              onChange={(x) => setFood(i, x)}
              onRemove={() => onChange({ foods: meal.foods.filter((_, j) => j !== i) })}
            />
          ))}
        </ul>
      )}
      {missed.length > 0 && (
        <ul className="flex flex-col gap-3">
          {missed.map((line, i) => (
            <Missed
              key={`${line}:${i}`}
              line={line}
              foods={foods}
              onPick={(f) => {
                if (f && meal.foods.length < PLAN_LIMITS.foods) onChange({ foods: [...meal.foods, asFood(line, f)] });
                onMissed(missed.filter((_, j) => j !== i));
              }}
            />
          ))}
        </ul>
      )}
      {meal.foods.length < PLAN_LIMITS.foods && (
        <AddFood
          foods={foods}
          onCustom={onCustom}
          onAdd={(f) => onChange({ foods: [...meal.foods, { food: f.key, qty: 1, unit: f.portions[0].label }] })}
        />
      )}
      <div className="-my-2 -ml-2 flex items-center">
        <button type="button" onClick={onCopy} className={quiet}>
          Copy meal
        </button>
        <button type="button" onClick={onRemove} className={quiet}>
          Remove meal
        </button>
        {kcal > 0 && <span className="ml-auto text-sm tabular-nums text-zinc-500">{Math.round(kcal).toLocaleString("en-US")} cal</span>}
      </div>
    </section>
  );
}

/** A pasted line that matched nothing, with the closest foods to pick from. */
function Missed({ line, foods, onPick }: { line: string; foods: Map<string, Food>; onPick: (f: Food | null) => void }) {
  const near = useMemo(() => closest(line, [...foods.values()]), [line, foods]);
  return (
    <li className="flex flex-col gap-2 rounded-md bg-zinc-50 p-3 text-sm dark:bg-zinc-900/50">
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="font-medium break-words">{line}</span>
          <span className="block text-zinc-600 dark:text-zinc-400">
            {near.length ? "Not on the list. Is it one of these?" : "Not on the list. Add it below from its label."}
          </span>
        </span>
        <button type="button" aria-label={`Leave out ${line}`} onClick={() => onPick(null)} className="-m-2 min-h-11 min-w-11 shrink-0 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
          ✕
        </button>
      </span>
      {near.length > 0 && (
        <span className="flex flex-wrap gap-2">
          {near.map((f) => (
            <button key={f.key} type="button" onClick={() => onPick(f)} className={`${secondary} text-left`}>
              {f.name}
            </button>
          ))}
        </span>
      )}
    </li>
  );
}

function FoodLine({
  line,
  food,
  kcal,
  onChange,
  onRemove,
}: {
  line: PlanFood;
  food: Food | undefined;
  kcal: number | null;
  onChange: (f: Partial<PlanFood>) => void;
  onRemove: () => void;
}) {
  const [qty, setQty] = useState(String(Math.round(line.qty * 100) / 100));
  const units = food ? [...food.portions.map((p) => p.label), ...(food.grams === 100 ? ["g"] : [])] : [line.unit];
  const name = food?.name ?? "Food no longer listed";
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm">
      <span className="flex w-full items-baseline justify-between gap-3">
        <span className="font-medium">{name}</span>
        {kcal !== null && <span className="shrink-0 tabular-nums text-zinc-500">{Math.round(kcal)} cal</span>}
      </span>
      <input
        aria-label={`Amount of ${name}`}
        inputMode="decimal"
        value={qty}
        onChange={(e) => {
          setQty(e.target.value);
          const n = num(e.target.value);
          if (n !== null && n > 0 && n <= 10000) onChange({ qty: n });
        }}
        onBlur={() => setQty(String(Math.round(line.qty * 100) / 100))}
        className={`${box} w-20`}
      />
      <select
        aria-label={`Unit for ${name}`}
        value={line.unit}
        onChange={(e) => {
          // Keep the same amount of food when switching to or from grams.
          const g = (u: string) => (u === "g" ? 1 : food?.portions.find((p) => p.label === u)?.g ?? 1);
          const to = e.target.value;
          const next = to === "g" || line.unit === "g" ? Math.max(Math.round(((line.qty * g(line.unit)) / g(to)) * 4) / 4, 0.25) : line.qty;
          setQty(String(next));
          onChange({ unit: to, qty: next });
        }}
        className={`${box} min-w-0 flex-1`}
      >
        {units.map((u) => (
          <option key={u}>{u}</option>
        ))}
      </select>
      <button type="button" aria-label={`Remove ${name}`} onClick={onRemove} className="min-h-11 min-w-11 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
        ✕
      </button>
    </li>
  );
}

function AddFood({ foods, onAdd, onCustom }: { foods: Map<string, Food>; onAdd: (f: Food) => void; onCustom: (c: CustomFood) => void }) {
  const [q, setQ] = useState("");
  const [label, setLabel] = useState(false);
  const hits = q.trim().length > 1 ? searchFoods([...foods.values()], q, 8) : [];
  if (label)
    return (
      <LabelForm
        name={q}
        onCancel={() => setLabel(false)}
        onAdd={(c) => {
          onCustom(c);
          onAdd({ key: c.key, name: c.name, grams: 1, n: c.n, portions: [{ label: "serving", g: 1 }] });
          setQ("");
          setLabel(false);
        }}
      />
    );
  return (
    <div className="flex flex-col gap-1">
      <input
        type="search"
        aria-label="Add a food"
        placeholder="Add a food"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && hits[0]) {
            e.preventDefault();
            onAdd(hits[0]);
            setQ("");
          }
        }}
        className={box}
      />
      {q.trim().length > 1 && (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {hits.map((f) => (
            <li key={f.key}>
              <button
                type="button"
                onClick={() => {
                  onAdd(f);
                  setQ("");
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                {f.name}
                <span className="shrink-0 text-zinc-500">
                  {Math.round(((f.n.kcal ?? 0) * f.portions[0].g) / f.grams)} cal / {f.portions[0].label}
                </span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setLabel(true)} className="min-h-11 w-full px-3 text-left text-sm text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900">
              Not here? Add it from its label
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

const LABEL_MAIN: Array<[Nutrient, string]> = [
  ["kcal", "Calories"],
  ["fat", "Total fat (g)"],
  ["satfat", "Saturated fat (g)"],
  ["sodium", "Sodium (mg)"],
  ["carbs", "Total carbs (g)"],
  ["fiber", "Fiber (g)"],
  ["sugar", "Added sugar (g)"],
  ["protein", "Protein (g)"],
];
/** Every US label lists these four. */
const ON_LABELS = ["d", "calcium", "iron", "potassium"];

function LabelForm({ name: start, onAdd, onCancel }: { name: string; onAdd: (c: CustomFood) => void; onCancel: () => void }) {
  const [name, setName] = useState(start);
  const [v, setV] = useState<Partial<Record<Nutrient, string>>>({});
  const [more, setMore] = useState(false);
  const input = (key: Nutrient, label: string) => (
    <label key={key} className="flex flex-col gap-1 text-xs text-zinc-500">
      {label}
      <input
        inputMode="decimal"
        value={v[key] ?? ""}
        onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))}
        className={`${box} w-full text-zinc-900 dark:text-zinc-50`}
      />
    </label>
  );
  const micros = MICROS.filter((m) => more || ON_LABELS.includes(m.key));
  const values = Object.entries(v).flatMap(([k, s]) => {
    const n = num(s);
    if (n === null || !Number.isFinite(n) || n < 0) return [];
    const m = MICROS.find((x) => x.key === k);
    return [[k as Nutrient, m ? (n / 100) * m.dv : n] as const];
  });
  return (
    <div className="flex flex-col gap-3 rounded-md bg-zinc-50 p-3 dark:bg-zinc-900/50">
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Food or supplement
        <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={`${box} text-zinc-900 dark:text-zinc-50`} />
      </label>
      <p className="text-xs text-zinc-500">Per serving, as on the label. Blank counts as none.</p>
      <div className="grid grid-cols-2 items-end gap-2">{LABEL_MAIN.map(([k, l]) => input(k, l))}</div>
      <p className="text-xs text-zinc-500">% Daily Value</p>
      <div className="grid grid-cols-2 items-end gap-2">{micros.map((m) => input(m.key, `${m.name} (%)`))}</div>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" disabled={!name.trim() || values.length === 0} onClick={() => onAdd({ key: `c_${newId()}`, name: name.trim(), n: Object.fromEntries(values) })} className={primary}>
          Add
        </button>
        {!more && (
          <button type="button" onClick={() => setMore(true)} className={quiet}>
            More vitamins
          </button>
        )}
        <button type="button" onClick={onCancel} className={quiet}>
          Cancel
        </button>
      </div>
    </div>
  );
}

const KG_PER_LB = 0.45359237;

function BodyCard({ body, year, onChange }: { body: Body | null; year: number; onChange: (b: Body | null) => void }) {
  const imperial = useDistanceUnit() === "mi";
  const [f, setF] = useState(() => {
    const inches = body ? Math.round(body.cm / 2.54) : 0;
    return {
      weight: body ? String(Math.round(imperial ? body.kg / KG_PER_LB : body.kg)) : "",
      cm: body ? String(Math.round(body.cm)) : "",
      ft: body ? String(Math.floor(inches / 12)) : "",
      inch: body ? String(inches % 12) : "",
      born: body ? String(body.born) : "",
      activity: body?.activity ?? 1,
    };
  });
  const set = (x: Partial<typeof f>) => {
    const next = { ...f, ...x };
    setF(next);
    const w = num(next.weight);
    const cm = imperial ? (num(next.ft) ?? 0) * 30.48 + (num(next.inch) ?? 0) * 2.54 : (num(next.cm) ?? 0);
    const born = num(next.born);
    const kg = w === null ? 0 : imperial ? w * KG_PER_LB : w;
    const ok = kg >= 25 && kg <= 400 && cm >= 100 && cm <= 250 && born !== null && Number.isInteger(born) && born >= 1900 && born <= year;
    onChange(ok ? { kg, cm, born: born!, activity: next.activity } : null);
  };
  const field = (key: "weight" | "cm" | "ft" | "inch" | "born", label: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-zinc-500">
      {label}
      <input inputMode="decimal" value={f[key]} onChange={(e) => set({ [key]: e.target.value })} className={`${box} w-full text-zinc-900 dark:text-zinc-50`} />
    </label>
  );
  return (
    <section className={card}>
      <h2 className="font-medium">
        Your calorie range <span className="font-normal text-zinc-500">(optional, only you see it)</span>
      </h2>
      <div className="flex gap-2">
        {field("weight", imperial ? "Weight (lb)" : "Weight (kg)")}
        {imperial ? (
          <>
            {field("ft", "Feet")}
            {field("inch", "Inches")}
          </>
        ) : (
          field("cm", "Height (cm)")
        )}
        {field("born", "Birth year")}
      </div>
      <select aria-label="How active you are" value={f.activity} onChange={(e) => set({ activity: Number(e.target.value) })} className={box}>
        {ACTIVITY.map((a, i) => (
          <option key={a.name} value={i}>
            {a.name}
          </option>
        ))}
      </select>
    </section>
  );
}

function PasteCard({ left, onAdd, onClose }: { left: number; onAdd: (m: Meal[], missed: Record<string, string[]>) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{ meals: number } | null>(null);
  const foods = useMemo(() => [...FOODS.values()], []);
  // It's in: the meals are what to look at now.
  if (result?.meals)
    return (
      <div role="status" className="text-sm">
        <p className="font-medium">
          Added {result.meals} {result.meals === 1 ? "meal" : "meals"}. Check the amounts.
        </p>
        {left > 0 && (
          <p className="text-zinc-600 dark:text-zinc-400">
            {left === 1 ? "One food isn’t on the list. It’s" : `${left} foods aren’t on the list. Each is`} in its meal, with the closest ones to pick.
          </p>
        )}
        <button type="button" onClick={() => setResult(null)} className={`${quiet} -ml-2`}>
          Paste more
        </button>
      </div>
    );
  return (
    <section className={card}>
      <h2 className="font-medium">Paste a plan</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        To have an AI write it: copy the instructions, give them to the assistant you use, tell it what you eat, and paste
        its answer here.
      </p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(planInstructions(foods));
            setCopied(true);
          } catch {
            // No clipboard access: show them so they can be copied by hand.
            setText(planInstructions(foods));
          }
        }}
        className={`${secondary} self-start`}
      >
        {copied ? "✓ Copied" : "Copy instructions"}
      </button>
      <textarea
        aria-label="Plan as text"
        rows={6}
        value={text}
        maxLength={20000}
        onChange={(e) => setText(e.target.value)}
        placeholder={"Breakfast, 07:30, every day\n1 cup Oatmeal, cooked\n2 egg Egg, whole"}
        className={`${box} py-2`}
      />
      {result && (
        <p role="status" className="text-sm">
          No meals found. Start each meal with its name, then one food on each line, with its amount first.
        </p>
      )}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={!text.trim()}
          onClick={() => {
            const r = parsePlanText(text, foods, newId);
            onAdd(r.meals, r.missed);
            setResult({ meals: r.meals.length });
            if (r.meals.length) setText("");
          }}
          className={primary}
        >
          Add to my plan
        </button>
        <button type="button" onClick={onClose} className={quiet}>
          Close
        </button>
      </div>
    </section>
  );
}
