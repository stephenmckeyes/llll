"use client";

// ---------------------------------------------------------------------------
// One day by the hour, shared by every calendar's Day view: a grid to scale, so
// what's free is as easy to see as what's taken. Things with no time sit above
// it. On your own calendar, tapping an empty hour puts something there.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";

import type { OccurrenceStatus } from "@/lib/domain/calendar-view";
import { gridHours, layoutLanes, timesOn, toHhmm, type HourItem } from "@/lib/domain/day-hours";
import type { TagMap } from "@/lib/domain/tags";
import { formatTime, formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useNowMinutes } from "@/lib/ui/use-now";

import type { DayInstance, DayMarkedItem } from "./day-list";
import { blockLook, HOUR_LINES, HourLabels, NowLine } from "./hour-grid";
import { SlotSheet } from "./slot-sheet";

/** Pixels per hour, and the shortest a block gets: one line of text. */
const PX = 48;
const MIN_BLOCK = 22;
/** Things with no time shown before "+N more". */
const MAX_CHIPS = 6;

type Entry = { inst: DayInstance; status: OccurrenceStatus };

export function HoursDay({
  dateStr,
  todayStr,
  visible,
  completed,
  missed,
  resolved,
  tagMap,
  readOnly,
  onOpen,
}: {
  dateStr: string;
  todayStr: string;
  visible: DayInstance[];
  completed: DayMarkedItem[];
  missed: DayMarkedItem[];
  /** Marked just now in the list, before the page has caught up. */
  resolved: ReadonlyMap<string, "completed" | "missed">;
  tagMap: TagMap;
  readOnly: boolean;
  onOpen: (inst: DayInstance) => void;
}) {
  const timeFormat = useTimeFormat();
  const now = useNowMinutes(dateStr === todayStr ? todayStr : null);
  /** The empty time that was tapped, in minutes. */
  const [slot, setSlot] = useState<number | null>(null);
  const [allChips, setAllChips] = useState(false);

  const { timed, untimed } = useMemo(() => {
    const timed: HourItem<Entry>[] = [];
    const untimed: Entry[] = [];
    const add = (inst: DayInstance, key: string, statusOf: (i: number) => OccurrenceStatus) =>
      timesOn(inst, dateStr).forEach((s, i) =>
        timed.push({ ...s, key: `${key}:${i}`, data: { inst, status: statusOf(i) } })
      );
    for (const inst of visible) {
      const marked = resolved.get(inst.id);
      if (timesOn(inst, dateStr).length === 0) untimed.push({ inst, status: marked ?? "pending" });
      // Something done three times a day is marked one time after another.
      else add(inst, inst.id, (i) => marked ?? (i < inst.completionCount ? "completed" : "pending"));
    }
    for (const [items, status] of [[completed, "completed"], [missed, "missed"]] as const) {
      for (const it of items) {
        // "3 times a week" has one entry per time it was done, at no set hour.
        if (it.instance.activity.rhythm.type !== "frequency") add(it.instance, it.id, () => status);
      }
    }
    return { timed, untimed };
  }, [visible, completed, missed, resolved, dateStr]);

  const [from, to] = gridHours(timed, now);
  const y = (minutes: number) => ((minutes - from * 60) / 60) * PX;
  const blocks = layoutLanes(timed, (MIN_BLOCK / PX) * 60);
  const chips = allChips ? untimed : untimed.slice(0, MAX_CHIPS);

  return (
    <div className="flex flex-col gap-3">
      {untimed.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Any time">
          {chips.map(({ inst, status }) => (
            <li key={inst.id} className="min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => onOpen(inst)}
                className={`flex min-h-9 max-w-full touch-manipulation items-center rounded-md border-l-[3px] px-2.5 text-left text-sm font-medium ${blockLook(status, inst.isPriority)}`}
              >
                <span className="min-w-0 truncate">{inst.overrideName ?? inst.activity.name}</span>
              </button>
            </li>
          ))}
          {untimed.length > chips.length && (
            <li>
              <button
                type="button"
                onClick={() => setAllChips(true)}
                className="min-h-9 touch-manipulation rounded-md px-2.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                +{untimed.length - chips.length} more
              </button>
            </li>
          )}
        </ul>
      )}

      {/* The side has the hours, so everything lines up with it. */}
      <div className="relative mt-1.5 pl-12" style={{ height: (to - from) * PX }}>
        <HourLabels from={from} to={to} px={PX} />
        <div className={`relative h-full border-b border-zinc-200 dark:border-zinc-800 ${HOUR_LINES}`} style={{ backgroundSize: `100% ${PX}px` }}>
          {now !== null && (
            <>
              <span aria-hidden style={{ height: y(now) }} className="absolute inset-x-0 top-0 bg-zinc-500/10" />
              {/* Where today opens once most of it is behind you (see DayList). */}
              {now >= 13 * 60 && <span data-now-anchor aria-hidden style={{ top: y(now - 180) }} className="absolute" />}
            </>
          )}
          {!readOnly && (
            <button
              type="button"
              aria-label="Put something at a time"
              onClick={(e) => {
                // A keyboard has no "where": take the next hour, or the morning.
                const minutes = e.detail
                  ? from * 60 + ((e.clientY - e.currentTarget.getBoundingClientRect().top) / PX) * 60
                  : Math.min((now ?? 8 * 60) + 60, 23 * 60);
                setSlot(Math.floor(minutes / 30) * 30);
              }}
              className="absolute inset-0 h-full w-full cursor-pointer touch-manipulation"
            />
          )}
          {slot !== null && (
            <span
              aria-hidden
              style={{ top: y(slot), height: PX / 2 }}
              className="pointer-events-none absolute inset-x-0 flex items-center rounded border-2 border-zinc-900 bg-white px-2 text-xs font-semibold dark:border-zinc-50 dark:bg-zinc-950"
            >
              {formatTime(toHhmm(slot), timeFormat)}
            </span>
          )}
          {blocks.map(({ item, from: a, to: b, lane, lanes }) => {
            const { inst, status } = item.data;
            const height = Math.max(MIN_BLOCK, y(b) - y(a) - 2);
            const place = inst.overridePlace ?? inst.activity.place;
            const when = item.end ? formatTimeRange(item.start, item.end, timeFormat) : formatTime(item.start, timeFormat);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onOpen(inst)}
                style={{
                  top: y(a) + 1,
                  height,
                  left: `${(lane / lanes) * 100}%`,
                  width: `calc(${100 / lanes}% - 2px)`,
                }}
                className={`absolute flex touch-manipulation overflow-hidden rounded border-l-[3px] px-2 text-left text-xs leading-4 ${
                  height < 36 ? "items-center gap-1.5" : "flex-col pt-1"
                } ${blockLook(status, inst.isPriority)}`}
              >
                <span className={`max-w-full font-semibold ${height < 52 ? "truncate" : "break-words"}`}>
                  {inst.overrideName ?? inst.activity.name}
                </span>
                <span suppressHydrationWarning className="max-w-full shrink-0 truncate opacity-80">
                  {when}
                  {place && height >= 36 && `, ${place}`}
                </span>
              </button>
            );
          })}
          {now !== null && <NowLine top={y(now)} />}
        </div>
      </div>

      {slot !== null && (
        <SlotSheet
          day={dateStr}
          at={slot}
          anyTime={untimed.filter((u) => u.status === "pending").map((u) => u.inst)}
          tagMap={tagMap}
          onClose={() => setSlot(null)}
        />
      )}
    </div>
  );
}
