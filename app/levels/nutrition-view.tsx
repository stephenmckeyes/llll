"use client";

// Nutrition: the food plans someone wrote themselves, a level for each, and what would
// raise it most. One of them is the one they're on; with more than one, what switching did
// (plan-compare.tsx). The editor (and its food list) loads when needed.

import dynamic from "next/dynamic";
import { useState } from "react";

import { moveFoodPlanStart, startFoodPlan, type FoodPlans, type HealthData } from "@/app/actions/health";
import type { PlanResult } from "@/lib/data/foods";
import { addDaysTo } from "@/lib/domain/health";
import { MAX_PLANS, MIN_MARKED_DAYS, TOO_FEW_CALORIES, emptyDays, nextPlanName, nutritionActivities, type Line, type NutritionPlan } from "@/lib/domain/nutrition";
import { DAY_NAMES, daysLabel } from "@/lib/domain/plan-text";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import { LevelTitle } from "./coach-link";
import { FoodDays } from "./food-days";
import { CalendarList, dayName, list, primary, quiet, secondary, useSave } from "./health-shared";
import { PlanCompare } from "./plan-compare";

const PlanEditor = dynamic(() => import("./plan-editor"), {
  loading: () => <p className="py-6 text-sm text-zinc-500">Loading foods…</p>,
});

const amount = (l: Line) =>
  `${(l.yours < 10 && l.yours % 1 ? Math.round(l.yours * 10) / 10 : Math.round(l.yours)).toLocaleString("en-US")}${l.unit ? ` ${l.unit}` : ""}`;

export function NutritionView({
  data,
  food,
  results,
  todayStr,
}: {
  data: HealthData;
  food: FoodPlans;
  /** By plan. */
  results: Record<string, PlanResult | null>;
  todayStr: string;
}) {
  const [editing, setEditing] = useState<"this" | "new" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const { save, pending, alert } = useSave();
  const { followed } = data;
  const { plans, stretches } = food;
  const current = stretches[0]?.planId;
  const shown = plans.find((p) => p.id === picked) ?? plans.find((p) => p.id === current) ?? plans[0];
  const plan = shown?.plan;
  const result = shown && results[shown.id];
  const title = (
    <LevelTitle levelKey="nutrition" emoji="🥦" name="Nutrition">
      A rough guide to how your usual food adds up, not a diary or a dietitian. For a plan made for you, find a coach.
    </LevelTitle>
  );
  if (editing || !plan || !result)
    return (
      <div className="flex flex-col gap-6">
        {title}
        {editing ? (
          <PlanEditor
            saved={editing === "this" ? (shown ?? null) : null}
            from={editing === "new" ? (shown ?? null) : null}
            name={nextPlanName(plans.map((p) => p.name))}
            only={plans.length < 2}
            todayStr={todayStr}
            onClose={() => setEditing(null)}
            onSaved={(id) => {
              setPicked(id);
              setEditing(null);
            }}
          />
        ) : (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Put in what you eat in a normal week. You get a level for how it covers what a body needs, and what would
              raise it most.
            </p>
            <button type="button" onClick={() => setEditing("new")} className={`${primary} self-start`}>
              Make my food plan
            </button>
          </>
        )}
      </div>
    );
  const missing = emptyDays(plan);
  const on = shown.id === current;
  const counted = on && followed.marked >= MIN_MARKED_DAYS;
  return (
    <div className="flex flex-col gap-6">
      {title}
      <div role="group" aria-label="Food plans" className="flex flex-wrap items-center gap-2">
        {plans.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p === shown}
            onClick={() => setPicked(p.id)}
            className={`min-h-11 max-w-full truncate rounded-lg px-4 text-sm font-medium ${
              p === shown
                ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                : "bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            }`}
          >
            {p.name}
          </button>
        ))}
        {plans.length < MAX_PLANS && (
          <button type="button" onClick={() => setEditing("new")} className={quiet}>
            + New plan
          </button>
        )}
      </div>
      <section className="flex flex-col gap-2">
        <p className="text-5xl font-semibold tabular-nums">
          <span className="sr-only">Level </span>
          {on ? result.now : result.level}
        </p>
        {on && plans.length > 1 && (
          <p className="text-sm">
            You’ve been on this plan since{" "}
            <span className="relative font-medium underline underline-offset-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900 dark:has-[:focus-visible]:ring-zinc-50">
              {dayName(stretches[0].from)}
              <input
                type="date"
                aria-label="The day you started this plan"
                value={stretches[0].from}
                min={stretches[1] && addDaysTo(stretches[1].from, 1)}
                max={todayStr}
                disabled={pending}
                onChange={(e) => e.target.value && save(() => moveFoodPlanStart(e.target.value, todayStr))}
                onClick={(e) => {
                  // With a mouse only the hidden calendar icon would open it.
                  if (!window.matchMedia("(pointer: fine)").matches) return;
                  try {
                    e.currentTarget.showPicker();
                  } catch {
                    // An old browser: typing still works.
                  }
                }}
                className="absolute -inset-y-3 inset-x-0 w-full cursor-pointer opacity-0"
              />
            </span>
            .
          </p>
        )}
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {counted
            ? `You followed your plan ${Math.round(followed.followed)} of ${followed.marked} days. Followed every day, it’s level ${result.level}.`
            : "The level if you follow it. An average US diet is about 50."}
        </p>
        {missing.length > 0 && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Nothing planned on {missing.map((d) => DAY_NAMES[d]).join(", ")}, so those days count as empty.
          </p>
        )}
        {missing.length === 0 && result.day.kcal < TOO_FEW_CALORIES && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Under {TOO_FEW_CALORIES.toLocaleString("en-US")} calories a day is too little for almost any adult. If eating
            less is on purpose, do it with a doctor or dietitian.
          </p>
        )}
        <div className="mt-1 flex flex-wrap gap-2">
          {!on && (
            <button type="button" disabled={pending} onClick={() => save(() => startFoodPlan(shown.id, todayStr))} className={primary}>
              {pending ? "One moment…" : "Start this plan today"}
            </button>
          )}
          <button type="button" onClick={() => setEditing("this")} className={on ? primary : secondary}>
            Edit this plan
          </button>
        </div>
        {alert}
      </section>

      {on && <FoodDays days={data.foodDays} todayStr={todayStr} />}
      {plans.length > 1 && <PlanCompare plans={plans} results={results} stretches={stretches} days={food.days} />}

      {result.fixes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-medium">What would raise it most</h2>
          <ul className={list}>
            {result.fixes.slice(0, result.sources.length).map((f, i) => (
              <li key={f.key} className="px-4 py-3 text-sm">
                <span className="font-medium">
                  {f.move === "less" ? "Less" : "More"} {f.name.charAt(0).toLowerCase() + f.name.slice(1)}
                </span>
                <span className="block text-zinc-600 dark:text-zinc-400">
                  {amount(f)} a day, aim for {f.target}
                  {result.sources[i].length > 0 && `. High in: ${result.sources[i].join(", ")}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">An average day</h2>
        <Lines lines={[...(result.energy ? [result.energy] : []), ...result.macros, ...result.limits]} />
        {!result.energy && (
          <p className="text-sm text-zinc-500">
            {Math.round(result.day.kcal).toLocaleString("en-US")} calories. Add your height and weight to the plan to see your range.
          </p>
        )}
        <details className="group">
          <summary className={`${quiet} -ml-2 flex cursor-pointer list-none items-center`}>
            <span className="group-open:hidden">
              Vitamins and minerals: {result.micros.filter((m) => m.score === 1).length} of {result.micros.length} covered
            </span>
            <span className="hidden group-open:inline">Hide vitamins and minerals</span>
          </summary>
          <Lines lines={result.micros} />
        </details>
      </section>

      <Meals plan={plan} />
      {data.plan && <CalendarList area="nutrition" items={nutritionActivities(data.plan)} linked={data.linked} todayStr={todayStr} />}
      <p className="text-xs text-zinc-500">
        Estimates from USDA and Health Canada food data (Open Government Licence – Canada); brands and cooking change them. If you’re pregnant, have a health condition or
        have had an eating disorder, work this out with a dietitian or doctor instead.
      </p>
    </div>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  return (
    <ul className={`${list} text-sm`}>
      {lines.map((l) => {
        const ok = l.score > 0.98;
        return (
          <li key={l.key} className="flex items-baseline gap-3 px-4 py-2.5">
            <span aria-hidden className={`w-4 shrink-0 ${ok ? "text-emerald-600 dark:text-emerald-500" : "text-zinc-400"}`}>
              {ok ? "✓" : l.move === "less" ? "↓" : "↑"}
            </span>
            <span className="min-w-0 flex-1">
              {l.name}
              <span className="sr-only">{ok ? ", on target" : l.move === "less" ? ", too much" : ", too little"}</span>
            </span>
            <span className="text-right tabular-nums">
              {amount(l)} <span className="text-zinc-500">/ {l.target}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Meals({ plan }: { plan: NutritionPlan }) {
  const format = useTimeFormat();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">Meals</h2>
      <ul className={`${list} text-sm`}>
        {plan.meals.map((m) => (
          <li key={m.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
            <span>
              {m.name}
              <span className="text-zinc-500"> · {m.foods.length} food{m.foods.length === 1 ? "" : "s"}</span>
            </span>
            <span className="text-right text-zinc-500">
              {[m.time && formatTime(m.time, format), daysLabel(m.days)].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
