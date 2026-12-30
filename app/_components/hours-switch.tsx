"use client";

// The Day and Week views' "List | Hours" switch.

import { useHoursSwitch } from "@/lib/ui/hours-mode";

const OPTIONS = [
  { on: false, label: "List", icon: "M4 6h16M4 12h16M4 18h16" },
  { on: true, label: "Hours", icon: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z" },
];

export function HoursSwitch() {
  const { picked, pending, pick } = useHoursSwitch();
  return (
    <div
      role="group"
      aria-label="Show days as"
      aria-busy={pending}
      className="relative flex overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700"
    >
      {OPTIONS.map((o) => (
        <button
          key={o.label}
          type="button"
          aria-pressed={picked === o.on}
          onClick={() => pick(o.on)}
          className={`flex min-h-10 touch-manipulation items-center gap-1.5 px-3 text-sm font-semibold transition-colors ${
            picked === o.on
              ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
              : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            className="h-4 w-4"
          >
            <path d={o.icon} />
          </svg>
          {o.label}
        </button>
      ))}
      {pending && <span aria-hidden className="loading-bar absolute inset-x-0 bottom-0 h-1" />}
    </div>
  );
}
