"use client";

// Nutrition: nine food habits checked once a week, one change to try, and
// protein for people who turn it on. No calories, no daily food diary.

import { useState } from "react";

import { saveFoodCheck, saveProtein, setProteinGoal, type HealthData } from "@/app/actions/health";
import { HABITS, foodChanges, mondayOf, onTarget, type FoodAnswers } from "@/lib/domain/health";

import { CoachLink } from "./coach-link";
import { ChangeCard, DayList, box, card, dayName, primary, quiet, useSave } from "./health-shared";

export function NutritionView({ data, todayStr }: { data: HealthData; todayStr: string }) {
  const latest = data.checks[0];
  const previous = data.checks[1];
  const due = latest?.week !== mondayOf(todayStr);
  const [editing, setEditing] = useState(false);
  const open = data.changes.find((c) => c.area === "nutrition");
  const habit = HABITS.find((h) => h.key === open?.kind);
  const before = open && data.checks.find((c) => c.week <= mondayOf(open.start_day));
  const showForm = due || editing;
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">
        <span aria-hidden>🥦</span> Nutrition
      </h1>
      {latest && !showForm && (
        <section className="flex flex-col gap-3">
          <p className="text-lg font-medium">
            {onTarget(latest.answers)} of {HABITS.length} habits on target
            {previous && (
              <span className="block text-sm font-normal text-zinc-500">
                {onTarget(previous.answers)} the check before
              </span>
            )}
          </p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {HABITS.map((h) => {
              const v = latest.answers[h.key];
              return (
                <li key={h.key} className="flex items-start gap-3">
                  <span aria-hidden className={`w-4 shrink-0 ${v === 2 ? "text-emerald-600 dark:text-emerald-500" : "text-zinc-400"}`}>
                    {v === 2 ? "✓" : "○"}
                  </span>
                  <span className="min-w-0 flex-1">{h.name}</span>
                  <span className="shrink-0 text-right text-zinc-600 dark:text-zinc-400">
                    {h.options[v]}
                    {v < 2 && <span className="text-zinc-500"> · aim {h.options[2].toLowerCase()}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => setEditing(true)} className={`${quiet} -ml-2 self-start`}>
            Change answers
          </button>
        </section>
      )}
      {showForm && (
        <CheckForm
          todayStr={todayStr}
          start={editing ? latest?.answers ?? {} : {}}
          first={!latest}
          onDone={() => setEditing(false)}
        />
      )}
      {(latest || open) && (
        <ChangeCard
          area="nutrition"
          open={open}
          options={latest && !showForm ? foodChanges(latest.answers) : []}
          todayStr={todayStr}
          result={
            habit && before && latest && latest.week > before.week ? (
              <p className="text-sm">
                {habit.name}: {habit.options[before.answers[habit.key]]} → {habit.options[latest.answers[habit.key]]}
              </p>
            ) : (
              <p className="text-sm text-zinc-500">Do this week’s check to see the difference.</p>
            )
          }
        />
      )}
      <CoachLink levelKey="nutrition" />
      <Protein data={data} todayStr={todayStr} />
    </div>
  );
}

function CheckForm({
  todayStr,
  start,
  first,
  onDone,
}: {
  todayStr: string;
  start: FoodAnswers;
  first: boolean;
  onDone: () => void;
}) {
  const [a, setA] = useState<FoodAnswers>(start);
  const { save, pending, alert } = useSave();
  const left = HABITS.filter((h) => a[h.key] === undefined).length;
  return (
    <section className={card}>
      <h2 className="font-medium">{first ? "Your usual week" : "The last 7 days"}</h2>
      {HABITS.map((h) => (
        <fieldset key={h.key}>
          <legend className="mb-1 text-sm">{h.name}</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {h.options.map((o, i) => (
              <button
                key={o}
                type="button"
                aria-pressed={a[h.key] === i}
                onClick={() => setA((x) => ({ ...x, [h.key]: i }))}
                className={`min-h-11 rounded-md border px-1 text-sm ${
                  a[h.key] === i
                    ? "border-zinc-900 bg-zinc-900 font-medium text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={pending || left > 0}
        onClick={() => save(() => saveFoodCheck(todayStr, a), onDone)}
        className={`${primary} self-start`}
      >
        {pending ? "Saving…" : left > 0 ? `${left} left` : "Save"}
      </button>
      {alert}
    </section>
  );
}

function Protein({ data, todayStr }: { data: HealthData; todayStr: string }) {
  const [setting, setSetting] = useState(false);
  const [day, setDay] = useState(todayStr);
  const byDay = new Map(data.logs.map((l) => [l.day, l.protein_g]));
  const goal = data.proteinGoal;
  if (goal === null && !setting)
    return (
      <button type="button" onClick={() => setSetting(true)} className={`${quiet} -ml-2 self-start`}>
        + Track protein (for building strength)
      </button>
    );
  return (
    <section className={card}>
      <h2 className="font-medium">Protein</h2>
      {goal === null || setting ? (
        <GoalForm goal={goal} onDone={() => setSetting(false)} />
      ) : (
        <>
          <ProteinForm key={`${day}:${byDay.get(day)}`} day={day} todayStr={todayStr} grams={byDay.get(day) ?? null} goal={goal} />
          <DayList
            todayStr={todayStr}
            day={day}
            onPick={setDay}
            valueOf={(d) => (byDay.get(d) == null ? null : `${byDay.get(d)} g`)}
          />
          <button type="button" onClick={() => setSetting(true)} className={`${quiet} -ml-2 self-start`}>
            Change goal
          </button>
        </>
      )}
    </section>
  );
}

function GoalForm({ goal, onDone }: { goal: number | null; onDone: () => void }) {
  const [g, setG] = useState(goal ? String(goal) : "");
  const { save, pending, alert } = useSave();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Grams a day
        <input inputMode="numeric" value={g} onChange={(e) => setG(e.target.value.replace(/\D/g, ""))} className={`${box} w-28`} />
      </label>
      <button type="button" disabled={pending || !g} onClick={() => save(() => setProteinGoal(Number(g)), onDone)} className={primary}>
        Save
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => (goal === null ? onDone() : save(() => setProteinGoal(null), onDone))}
        className={quiet}
      >
        {goal === null ? "Cancel" : "Stop tracking"}
      </button>
      <p className="w-full text-sm text-zinc-500">
        When lifting, about 0.7 g per pound of body weight (1.6 g per kg) is enough for most people. Ask your doctor first
        if you have kidney disease.
      </p>
      {alert}
    </div>
  );
}

function ProteinForm({ day, todayStr, grams, goal }: { day: string; todayStr: string; grams: number | null; goal: number }) {
  const [g, setG] = useState(grams === null ? "" : String(grams));
  const { save, pending, alert } = useSave();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        {day === todayStr ? "Today" : dayName(day)}, grams (goal {goal})
        <input inputMode="numeric" value={g} onChange={(e) => setG(e.target.value.replace(/\D/g, ""))} className={`${box} w-28`} />
      </label>
      <button
        type="button"
        disabled={pending || g === (grams === null ? "" : String(grams))}
        onClick={() => save(() => saveProtein(day, g === "" ? null : Number(g)))}
        className={primary}
      >
        {pending ? "Saving…" : "Save"}
      </button>
      {alert}
    </div>
  );
}
