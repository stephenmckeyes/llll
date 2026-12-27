// The last 7 days, oldest first: filled = met the mark, ring = logged but short,
// faint = nothing logged.

import type { HealthStatus } from "@/lib/domain/health";

export function WeekDots({ days }: { days: HealthStatus["days"] }) {
  return (
    <span aria-hidden className="flex gap-1.5">
      {days.map((d) => (
        <span
          key={d.day}
          className={`h-2.5 w-2.5 rounded-full ${
            d.met
              ? "bg-emerald-600 dark:bg-emerald-500"
              : d.met === false
                ? "border-2 border-zinc-500"
                : "bg-zinc-200 dark:bg-zinc-800"
          }`}
        />
      ))}
    </span>
  );
}
