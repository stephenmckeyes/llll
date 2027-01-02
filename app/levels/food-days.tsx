"use client";

// How the last week went against the food plan: tap a day, say how it went. A meal that
// was swapped is checked against five things anyone can see on a plate, so a good one
// counts in full and a poor one is known for what it was.

import { useState } from "react";

import { saveFoodDay } from "@/app/actions/health";
import { lastDays } from "@/lib/domain/health";
import { SWAP_CHECKS, swapScore, type FoodDay } from "@/lib/domain/nutrition";

import { dayName, primary, quiet, useSave } from "./health-shared";

const CHOICES = [
  { emoji: "🥗", name: "On plan", score: 1 },
  { emoji: "🔁", name: "Swapped a meal", score: null },
  { emoji: "🌗", name: "Half of it", score: 0.5 },
  { emoji: "🍕", name: "Off plan", score: 0 },
] as const;

const weekday = (d: string, weekday: "short" | "long") => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday });

const isChoice = (d: FoodDay | undefined, c: (typeof CHOICES)[number]) =>
  !!d && !d.open && (c.score === null ? d.swap !== null : d.swap === null && d.score === c.score);

export function FoodDays({ days, todayStr }: { days: FoodDay[]; todayStr: string }) {
  const week = lastDays(todayStr, 7);
  const [day, setDay] = useState(todayStr);
  const [swap, setSwap] = useState<boolean[] | null>(null);
  const { save, pending, alert } = useSave();
  const known = days.find((d) => d.day === day);
  const worth = swap && swapScore(swap);
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">
        How did you eat {day === todayStr ? "today" : `on ${weekday(day, "long")}`}?
      </h2>
      <div className="grid grid-cols-7 gap-1">
        {week.map((d) => {
          const it = days.find((x) => x.day === d);
          const on = d === day;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={`${dayName(d)}: ${it ? `${Math.round(it.score * 100)}% on plan` : "not filled in"}`}
              onClick={() => {
                setDay(d);
                setSwap(null);
              }}
              className={`flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-lg text-xs ${
                on ? "bg-zinc-100 font-semibold dark:bg-zinc-900" : "text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              }`}
            >
              {weekday(d, "short")}
              <span
                aria-hidden
                className={`relative h-3.5 w-3.5 overflow-hidden rounded-full ${
                  it ? "border-2 border-emerald-600 dark:border-emerald-500" : "bg-zinc-200 dark:bg-zinc-700"
                }`}
              >
                {it && (
                  <span
                    className="absolute inset-x-0 bottom-0 bg-emerald-600 dark:bg-emerald-500"
                    style={{ height: `${Math.round(it.score * 100)}%` }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
      {known?.meals && !swap && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {known.meals.done} of {known.meals.of} planned meals ticked off on your calendar{known.open ? " so far" : ""}. Tap below if it was different.
        </p>
      )}
      {swap ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Tap what was true of the meal you had instead.</p>
          <div className="flex flex-col gap-1.5">
            {SWAP_CHECKS.map((text, i) => (
              <button
                key={text}
                type="button"
                aria-pressed={swap[i]}
                onClick={() => setSwap(swap.map((x, j) => (j === i ? !x : x)))}
                className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm ${
                  swap[i]
                    ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950"
                    : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                <span aria-hidden className="w-4 shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                  {swap[i] ? "✓" : ""}
                </span>
                {text}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="text-sm">
            <span className="font-medium">
              {worth === 1 ? "As good as your plan." : `Not quite your plan: ${Math.round(worth! * 100)}% of a day on it.`}
            </span>{" "}
            <span className="text-zinc-600 dark:text-zinc-400">
              {worth === 1
                ? "It counts in full."
                : "Restaurant meals average about 200 calories more than meals from home, and most people guess too low."}
            </span>
          </p>
          <div className="flex items-center gap-1">
            <button type="button" disabled={pending} onClick={() => save(() => saveFoodDay(day, { swap }), () => setSwap(null))} className={primary}>
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setSwap(null)} className={quiet}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CHOICES.map((c) => {
            const on = isChoice(known, c);
            return (
              <button
                key={c.name}
                type="button"
                aria-pressed={on}
                disabled={pending}
                onClick={() =>
                  c.score === null ? setSwap(known?.swap ?? SWAP_CHECKS.map(() => false)) : save(() => saveFoodDay(day, { score: c.score }))
                }
                className={`flex min-h-12 items-center gap-2 rounded-lg border px-3 text-left text-sm font-medium disabled:opacity-60 ${
                  on
                    ? "border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950"
                    : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                <span aria-hidden className="text-lg">{c.emoji}</span>
                {c.name}
              </button>
            );
          })}
        </div>
      )}
      {alert}
    </section>
  );
}
