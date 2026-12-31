"use client";

// ---------------------------------------------------------------------------
// The pieces every hour grid shares (a day, or a week's seven columns): the
// hours down the side, the lines, how a block looks, and the line for now.
// ---------------------------------------------------------------------------

import { toHhmm } from "@/lib/domain/day-hours";
import type { OccurrenceStatus } from "@/lib/domain/calendar-view";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

/** A line at the top of every hour. Set `backgroundSize` to `100% <px per hour>px`. */
export const HOUR_LINES =
  "bg-[linear-gradient(to_bottom,var(--color-zinc-200)_1px,transparent_1px)] dark:bg-[linear-gradient(to_bottom,var(--color-zinc-800)_1px,transparent_1px)]";

/** The hours down the left side, each beside its line. */
export function HourLabels({ from, to, px, every = 1 }: { from: number; to: number; px: number; every?: number }) {
  const timeFormat = useTimeFormat();
  return Array.from({ length: Math.ceil((to - from) / every) }, (_, n) => n * every).map((i) => (
    <span
      key={i}
      aria-hidden
      suppressHydrationWarning
      style={{ top: i * px }}
      className="absolute left-0 -translate-y-1/2 whitespace-nowrap text-[11px] tabular-nums text-zinc-500 first:translate-y-0"
    >
      {formatTime(toHhmm((from + i) * 60), timeFormat).replace(":00", "")}
    </span>
  ));
}

export function blockLook(status: OccurrenceStatus, top: boolean | undefined): string {
  if (status === "completed")
    return "border-zinc-400 bg-zinc-100 text-zinc-500 line-through dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-400";
  if (status === "missed")
    return "border-red-400 bg-zinc-100 text-red-700 dark:border-red-800 dark:bg-zinc-900 dark:text-red-400";
  return top
    ? "border-sky-600 bg-sky-200 text-sky-950 dark:border-sky-400 dark:bg-sky-900 dark:text-sky-50"
    : "border-zinc-700 bg-zinc-200 text-zinc-950 dark:border-zinc-400 dark:bg-zinc-800 dark:text-zinc-50";
}

export function NowLine({ top }: { top: number }) {
  return (
    <span
      role="img"
      aria-label="Now"
      style={{ top }}
      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 -translate-y-1/2 bg-red-600 before:absolute before:-left-1 before:-top-[3px] before:h-2 before:w-2 before:rounded-full before:bg-red-600 dark:bg-red-400 dark:before:bg-red-400"
    />
  );
}
