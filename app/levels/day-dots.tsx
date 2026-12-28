// Days, oldest first: filled = met the mark, ring = logged but short, faint =
// nothing logged.

export function DayDots({ days }: { days: Array<{ day: string; met: boolean | null }> }) {
  return (
    <span aria-hidden className="flex flex-wrap gap-1.5">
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
