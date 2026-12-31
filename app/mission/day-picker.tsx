"use client";

// The seven days of the week as buttons. `one` = only one can be on.

import type { DayOfWeek } from "@/lib/validators/rhythm";

const DAYS: Array<[DayOfWeek, string, string]> = [
  ["mon", "M", "Monday"],
  ["tue", "T", "Tuesday"],
  ["wed", "W", "Wednesday"],
  ["thu", "T", "Thursday"],
  ["fri", "F", "Friday"],
  ["sat", "S", "Saturday"],
  ["sun", "S", "Sunday"],
];

export function DayPicker({ days, one = false, onChange }: { days: DayOfWeek[]; one?: boolean; onChange: (d: DayOfWeek[]) => void }) {
  return (
    <div className="flex gap-1.5">
      {DAYS.map(([key, letter, name]) => {
        const on = days.includes(key);
        return (
          <button
            key={key}
            type="button"
            aria-label={name}
            aria-pressed={on}
            onClick={() => {
              if (one) return onChange([key]);
              const next = on ? days.filter((d) => d !== key) : [...days, key];
              // In week order, so it reads Mon, Thu and not Thu, Mon.
              if (next.length > 0) onChange(DAYS.map(([k]) => k).filter((k) => next.includes(k)));
            }}
            className={`h-9 w-9 rounded-full text-sm font-medium ${
              on
                ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            }`}
          >
            {letter}
          </button>
        );
      })}
    </div>
  );
}
