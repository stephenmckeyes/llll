"use client";

// Nutrition: the week's food plan someone wrote themselves, one level for it, and
// what would raise it most. The editor (and its food list) loads when needed.

import dynamic from "next/dynamic";
import { useState } from "react";

import type { HealthData } from "@/app/actions/health";
import type { PlanResult } from "@/lib/data/foods";
import { MIN_MARKED_DAYS, TOO_FEW_CALORIES, emptyDays, nutritionActivities, type Line } from "@/lib/domain/nutrition";
import { DAY_NAMES, daysLabel } from "@/lib/domain/plan-text";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import { CoachLink } from "./coach-link";
import { FoodDays } from "./food-days";
import { CalendarList, list, primary, quiet } from "./health-shared";

const PlanEditor = dynamic(() => import("./plan-editor"), {
  loading: () => <p className="py-6 text-sm text-zinc-500">Loading foods…</p>,
});

const amount = (l: Line) =>
  `${(l.yours < 10 && l.yours % 1 ? Math.round(l.yours * 10) / 10 : Math.round(l.yours)).toLocaleString("en-US")}${l.unit ? ` ${l.unit}` : ""}`;

export function NutritionView({ data, result, todayStr }: { data: HealthData; result: PlanResult | null; todayStr: string }) {
  const [editing, setEditing] = useState(false);
  const { plan, followed } = data;
  const title = (
    <h1 className="text-3xl font-semibold tracking-tight">
      <span aria-hidden>🥦</span> Nutrition
    </h1>
  );
  if (editing || !plan || !result)
    return (
      <div className="flex flex-col gap-6">
        {title}
        {editing ? (
          <PlanEditor plan={plan} todayStr={todayStr} onClose={() => setEditing(false)} />
        ) : (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Put in what you eat in a normal week. You get a level for how it covers what a body needs, and what would
              raise it most.
            </p>
            <button type="button" onClick={() => setEditing(true)} className={`${primary} self-start`}>
              Make my food plan
            </button>
            <CoachLink levelKey="nutrition" />
          </>
        )}
      </div>
    );
  const missing = emptyDays(plan);
  const counted = followed.marked >= MIN_MARKED_DAYS;
  return (
    <div className="flex flex-col gap-6">
      {title}
      <section className="flex flex-col gap-2">
        <p className="text-5xl font-semibold tabular-nums">
          <span className="sr-only">Level </span>
          {result.now}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {counted
            ? `You followed your plan ${Math.round(followed.followed)} of ${followed.marked} days. Followed every day, it’s level ${result.level}.`
            : "Your plan’s level, if you follow it. An average US diet is about 50."}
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
        <button type="button" onClick={() => setEditing(true)} className={`${primary} mt-1 self-start`}>
          Edit my plan
        </button>
      </section>

      <FoodDays days={data.foodDays} todayStr={todayStr} />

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

      <Meals data={data} />
      <CalendarList area="nutrition" items={nutritionActivities()} linked={data.linked} todayStr={todayStr} />
      <CoachLink levelKey="nutrition" />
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

function Meals({ data }: { data: HealthData }) {
  const format = useTimeFormat();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">My plan</h2>
      <ul className={`${list} text-sm`}>
        {data.plan!.meals.map((m) => (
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
