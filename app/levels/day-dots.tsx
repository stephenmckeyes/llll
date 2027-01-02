// Days, oldest first: filled = met the mark, half = one part of it, ring = logged but short,
// faint = nothing logged.

export function DayDots({ days }: { days: Array<{ day: string; met: boolean | null; half?: true }> }) {
  return (
    <span aria-hidden className="flex flex-wrap gap-1.5">
      {days.map((d) => (
        <span
          key={d.day}
          className={`h-2.5 w-2.5 rounded-full ${
            d.met
              ? "bg-emerald-600 dark:bg-emerald-500"
              : d.half
                ? "border-2 border-emerald-600 bg-[linear-gradient(to_top,var(--color-emerald-600)_50%,transparent_50%)] dark:border-emerald-500 dark:bg-[linear-gradient(to_top,var(--color-emerald-500)_50%,transparent_50%)]"
              : d.met === false
                ? "border-2 border-zinc-500"
                : "bg-zinc-200 dark:bg-zinc-800"
          }`}
        />
      ))}
    </span>
  );
}
