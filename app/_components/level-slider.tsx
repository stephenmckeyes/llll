"use client";

// Pick a level 1–99 with what it takes in plain words right under it. Used for
// the minimum on an invitation and the min / max level filters.

import { SKILL_NAME, levelInPlainWords, type SkillKey } from "@/lib/domain/levels";
import type { DistUnit } from "@/lib/domain/cardio";

const step =
  "grid h-9 w-9 shrink-0 place-items-center rounded-md border border-zinc-300 text-lg leading-none hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800";

export function LevelSlider({
  label,
  skill,
  value,
  onChange,
  unit,
}: {
  label: string;
  skill: SkillKey;
  value: number;
  onChange: (v: number) => void;
  unit: DistUnit;
}) {
  const set = (v: number) => onChange(Math.min(99, Math.max(1, v)));
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => set(value - 1)} disabled={value <= 1} aria-label="Lower" className={step}>
          −
        </button>
        <input
          type="range"
          min={1}
          max={99}
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          aria-label={label}
          aria-valuetext={`${SKILL_NAME[skill]} ${value}`}
          className="h-9 min-w-0 flex-1 accent-zinc-900 dark:accent-zinc-50"
        />
        <button type="button" onClick={() => set(value + 1)} disabled={value >= 99} aria-label="Higher" className={step}>
          +
        </button>
      </div>
      <p>
        <span className="font-medium">
          {label}: {SKILL_NAME[skill]} {value}.
        </span>{" "}
        <span className="text-zinc-600 dark:text-zinc-400">{levelInPlainWords(skill, value, unit)}</span>
      </p>
    </div>
  );
}
