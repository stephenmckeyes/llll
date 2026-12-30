"use client";

// ---------------------------------------------------------------------------
// One day by the clock, shared by every calendar's Day view: things in order
// with their times down the side, taller the longer they last, the gaps between
// them, and where now falls. Things with no time sit underneath.
// ---------------------------------------------------------------------------

import { useMemo, useState, type ReactNode } from "react";

import { layoutDay, timesOn, toHhmm, type HourItem } from "@/lib/domain/day-hours";
import { tagColorFor, tagDotClasses, type TagMap } from "@/lib/domain/tags";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useNowMinutes } from "@/lib/ui/use-now";

import type { DayInstance, DayMarkedItem } from "./day-list";
import { NewActivityModal } from "./new-activity-modal";

type Entry = {
  inst: DayInstance;
  /** The full row, or one line: finished, or another time of the same thing. */
  line: "✓" | "✗" | "" | null;
};

const PX_PER_MINUTE = 0.75;

export function HoursDay({
  dateStr,
  todayStr,
  visible,
  completed,
  missed,
  tagMap,
  readOnly,
  onOpen,
  onPlan,
  renderRow,
}: {
  dateStr: string;
  todayStr: string;
  visible: DayInstance[];
  completed: DayMarkedItem[];
  missed: DayMarkedItem[];
  tagMap: TagMap;
  readOnly: boolean;
  onOpen: (inst: DayInstance) => void;
  /** Give the things with no time a time. Absent in read-only calendars and on past days. */
  onPlan?: () => void;
  /** The same row the List shows. */
  renderRow: (inst: DayInstance, timed: boolean) => ReactNode;
}) {
  const timeFormat = useTimeFormat();
  const now = useNowMinutes(dateStr === todayStr ? todayStr : null);
  const [addAt, setAddAt] = useState<string | null>(null);

  const { timed, untimed } = useMemo(() => {
    const timed: HourItem<Entry>[] = [];
    const untimed: DayInstance[] = [];
    for (const inst of visible) {
      const slots = timesOn(inst, dateStr);
      if (slots.length === 0) untimed.push(inst);
      // Something done three times a day gets its full row at the next one due.
      const next = Math.min(inst.completionCount, slots.length - 1);
      slots.forEach((slot, i) =>
        timed.push({
          ...slot,
          key: `${inst.id}:${i}`,
          data: { inst, line: i === next ? null : i < next ? "✓" : "" },
          quiet: i < next,
        })
      );
    }
    for (const [items, line] of [[completed, "✓"], [missed, "✗"]] as const) {
      for (const it of items) {
        // "3 times a week" has one entry per time it was done, at no set hour.
        if (it.instance.activity.rhythm.type === "frequency") continue;
        timesOn(it.instance, dateStr).forEach((slot, i) =>
          timed.push({ ...slot, key: `${it.id}:${i}`, data: { inst: it.instance, line }, quiet: true })
        );
      }
    }
    return { timed, untimed };
  }, [visible, completed, missed, dateStr]);

  const parts = layoutDay(timed, { now, free: !readOnly && dateStr >= todayStr });
  const clock = (minutes: number) => formatTime(toHhmm(minutes), timeFormat);

  return (
    <div className="flex flex-col gap-2">
      {parts.map((p) => {
        if (p.kind === "now") {
          return (
            <Rail key="now" time={<b className="text-red-600 dark:text-red-400">{clock(p.at)}</b>}>
              <div className="mt-[7px] h-0.5 rounded bg-red-600 dark:bg-red-400" role="img" aria-label="Now" />
            </Rail>
          );
        }
        if (p.kind === "free") {
          return (
            <Rail key={`free-${p.from}`}>
              <button
                type="button"
                onClick={() => setAddAt(toHhmm(Math.ceil(p.from / 15) * 15))}
                className="flex min-h-10 w-full touch-manipulation items-center justify-between rounded-md border border-dashed border-zinc-300 px-3 text-sm text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                {p.to === null ? "Free from here" : `${duration(p.to - p.from)} free`}
                <span aria-hidden className="text-base">+</span>
              </button>
            </Rail>
          );
        }
        const { item, minutes } = p;
        const { inst, line } = item.data;
        const name = inst.overrideName ?? inst.activity.name;
        return (
          <Rail
            key={item.key}
            time={
              <span suppressHydrationWarning className={line === null ? "" : "text-zinc-500"}>
                <b className="block font-semibold">{formatTime(item.start, timeFormat)}</b>
                {item.end && line === null && (
                  <span className="block text-zinc-500">{formatTime(item.end, timeFormat)}</span>
                )}
              </span>
            }
            bar={inst.tags[0] ? tagDotClasses(tagColorFor(inst.tags[0], tagMap)) : "bg-zinc-400"}
            now={p.now}
          >
            {line === null ? (
              <ul
                className="flex flex-col [&>li]:flex-1"
                style={{ minHeight: Math.min(200, minutes * PX_PER_MINUTE) }}
              >
                {renderRow(inst, true)}
              </ul>
            ) : (
              <button
                type="button"
                onClick={() => onOpen(inst)}
                className="flex min-h-9 w-full touch-manipulation items-center gap-2 rounded px-2 text-left text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                {line && <span aria-label={line === "✓" ? "Done" : "Missed"}>{line}</span>}
                <span className={`min-w-0 truncate ${line === "✓" ? "line-through" : ""}`}>{name}</span>
              </button>
            )}
            {p.overlaps && (
              <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                Same time as {p.overlaps.data.inst.overrideName ?? p.overlaps.data.inst.activity.name}
              </p>
            )}
          </Rail>
        );
      })}

      {untimed.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex min-h-8 items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-zinc-500">Any time</h3>
            {onPlan && (
              <button
                type="button"
                onClick={onPlan}
                className="tap touch-manipulation rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                Set times
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-2">{untimed.map((inst) => renderRow(inst, false))}</ul>
        </div>
      )}

      {addAt && (
        <NewActivityModal
          startDate={dateStr}
          initial={{ scheduled_times: [addAt] }}
          tagMap={tagMap}
          onClose={() => setAddAt(null)}
        />
      )}
    </div>
  );
}

function Rail({
  time,
  bar,
  now = false,
  children,
}: {
  time?: ReactNode;
  /** Color of the strip beside the row. */
  bar?: string;
  /** Happening now. */
  now?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`flex gap-1.5 ${now ? "rounded-md bg-zinc-100 py-1 dark:bg-zinc-900" : ""}`}>
      <div className="w-[3.4rem] shrink-0 whitespace-nowrap text-right text-[11px] leading-4 tabular-nums">{time}</div>
      <span aria-hidden className={`w-1 shrink-0 rounded-full ${bar ?? ""}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ");
}
