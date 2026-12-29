"use client";

// One skill in five steps: tap the hardest one you can do. One tap, no log.

import Link from "next/link";
import { useState, useTransition } from "react";

import { setStep } from "@/app/actions/kit";
import { stepRange, stepSkillFor, type StepSkillKey } from "@/lib/domain/steps";

import { primary, quiet } from "./health-shared";

export function StepView({ skillKey, initial }: { skillKey: StepSkillKey; initial: number | null }) {
  const skill = stepSkillFor(skillKey)!;
  const [mine, setMine] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  function pick(step: number | null) {
    const before = mine;
    setMine(step);
    setFailed(false);
    start(async () => {
      const r = await setStep(skillKey, step).catch(() => ({ error: "" }));
      if ("error" in r) {
        setMine(before);
        setFailed(true);
      }
    });
  }
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <span aria-hidden>{skill.emoji}</span> {skill.name}
        </h1>
        <p className="mt-1 text-sm text-zinc-500">Pick the hardest one you can do on an ordinary day.</p>
      </div>
      <ol className="flex flex-col divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {skill.steps.map((s, i) => {
          const step = i + 1;
          const on = mine === step;
          return (
            <li key={s.short}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => pick(step)}
                className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left ${
                  on ? "bg-zinc-100 dark:bg-zinc-900" : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                }`}
              >
                <span
                  aria-hidden
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-sm ${
                    mine !== null && step <= mine
                      ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600"
                      : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {mine !== null && step <= mine ? "✓" : ""}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{stepRange(skill, step)}</span>
                  <span className="block text-sm text-zinc-600 dark:text-zinc-400">{s.can}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {failed && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          Couldn&rsquo;t save that. Try again.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {mine !== null && (
          <Link href={`/adventures?type=${skill.category}&fit=mine`} className={`${primary} inline-flex items-center`}>
            Find places at my level
          </Link>
        )}
        {mine !== null && (
          <button type="button" onClick={() => pick(null)} className={quiet}>
            Clear
          </button>
        )}
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{skill.note}</p>
    </div>
  );
}
