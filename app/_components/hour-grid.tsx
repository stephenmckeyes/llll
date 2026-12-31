"use client";

// ---------------------------------------------------------------------------
// The pieces every hour grid shares (a day, or a week's seven columns): the
// hours down the side, the lines, how a block looks, and the line for now.
// ---------------------------------------------------------------------------

import { toHhmm, type Clash } from "@/lib/domain/day-hours";
import type { OccurrenceStatus } from "@/lib/domain/calendar-view";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

/** A line at the top of every hour. Set `backgroundSize` to `100% <px per hour>px`. */
export const HOUR_LINES =
  "bg-[linear-gradient(to_bottom,var(--color-zinc-200)_1px,transparent_1px)] dark:bg-[linear-gradient(to_bottom,var(--color-zinc-800)_1px,transparent_1px)]";

/** The hours down the left side, each beside its line. A clash puts its own time there. */
export function HourLabels({
  from,
  to,
  px,
  every = 1,
  clashes = [],
}: {
  from: number;
  to: number;
  px: number;
  every?: number;
  clashes?: Clash[];
}) {
  const timeFormat = useTimeFormat();
  const room = (i: number) =>
    clashes.every((c) => {
      const below = i * px - ((c.from - from * 60) / 60) * px;
      return below < -14 || below > 30;
    });
  return Array.from({ length: Math.ceil((to - from) / every) }, (_, n) => n * every).filter(room).map((i) => (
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

/** Two things at once: a bold line from the time on the left across to them, and a bar down
 *  the hours for as long as it lasts. The words say what the color means. */
export function ClashMark({ top, height, at, count }: { top: number; height: number; at: number; count: number }) {
  const timeFormat = useTimeFormat();
  return (
    <div
      role="note"
      suppressHydrationWarning
      aria-label={`${count} things at once from ${formatTime(toHhmm(at), timeFormat)}`}
      className="pointer-events-none absolute inset-x-0 z-10"
      style={{ top }}
    >
      <span className="absolute left-0 top-0 w-11 -translate-y-[7px] bg-white text-[11px] font-bold leading-[13px] text-amber-700 dark:bg-zinc-950 dark:text-amber-400">
        <span suppressHydrationWarning className="block whitespace-nowrap tabular-nums">
          {formatTime(toHhmm(at), timeFormat).replace(":00", "")}
        </span>
        overlap
      </span>
      <span className="absolute left-11 right-0 top-0 h-[3px] -translate-y-1/2 rounded-full bg-amber-500" />
      <span className="absolute left-11 top-0 w-1 rounded-full bg-amber-500" style={{ height }} />
    </div>
  );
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
