"use client";

// ---------------------------------------------------------------------------
// One day by the hour, shared by every calendar's Day view: a grid to scale, so
// what's free is as easy to see as what's taken. Things with no time sit above
// it, labeled down the same side as the hours. Things at the same time go side by
// side under a bold line from the hour, and scroll sideways only when they don't
// fit. On your own calendar, tapping an empty hour puts something there.
//
// Every day is in the list, but only the ones near the screen draw what's in them.
// The height is known from the hours alone, so nothing moves when one does.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";

import type { OccurrenceStatus } from "@/lib/domain/calendar-view";
import { clashes, gridHours, layoutLanes, timesOn, toHhmm, type HourItem } from "@/lib/domain/day-hours";
import type { TagMap } from "@/lib/domain/tags";
import { formatTime, formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useNowMinutes } from "@/lib/ui/use-now";

import type { DayInstance, DayMarkedItem } from "./day-list";
import { blockLook, ClashMark, HOUR_LINES, HourLabels, NowLine } from "./hour-grid";
import { SlotSheet } from "./slot-sheet";

/** Pixels per hour, and the shortest a block gets: one line of text. */
const PX = 48;
const MIN_BLOCK = 22;
/** The narrowest a block gets before its neighbors are a scroll away: room for a name. */
const MIN_WIDTH = 120;
/** Side by side in what's on screen (100cqw), or that. */
const widthOf = (lanes: number) => `max(${100 / lanes}cqw, ${MIN_WIDTH}px)`;
/** Things with no time shown before "+N more". */
const MAX_CHIPS = 6;

type Entry = { inst: DayInstance; status: OccurrenceStatus };

type HoursDayData = {
  dateStr: string;
  visible: DayInstance[];
  completed: DayMarkedItem[];
  missed: DayMarkedItem[];
};
/** Marked just now in the list, before the page has caught up. */
type Resolved = ReadonlyMap<string, "completed" | "missed">;

function entriesOf({ dateStr, visible, completed, missed }: HoursDayData, resolved: Resolved) {
  const timed: HourItem<Entry>[] = [];
  const untimed: Entry[] = [];
  const add = (inst: DayInstance, key: string, statusOf: (i: number) => OccurrenceStatus) =>
    timesOn(inst, dateStr).forEach((s, i) =>
      timed.push({
        ...s,
        key: `${key}:${i}`,
        data: { inst, status: statusOf(i) },
        quiet: statusOf(i) !== "pending",
      }),
    );
  for (const inst of visible) {
    const marked = resolved.get(inst.id);
    if (timesOn(inst, dateStr).length === 0) untimed.push({ inst, status: marked ?? "pending" });
    // Something done three times a day is marked one time after another.
    else add(inst, inst.id, (i) => marked ?? (i < inst.completionCount ? "completed" : "pending"));
  }
  for (const [items, status] of [
    [completed, "completed"],
    [missed, "missed"],
  ] as const) {
    for (const it of items) {
      // "3 times a week" has one entry per time it was done, at no set hour.
      if (it.instance.activity.rhythm.type !== "frequency") add(it.instance, it.id, () => status);
    }
  }
  return { timed, untimed };
}

/** Whether this day is close enough to the screen to be worth drawing. */
function useNear(first: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(first);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new IntersectionObserver(([e]) => setNear(e.isIntersecting), {
      root: el.closest("[data-day-scroll]"),
      rootMargin: "1000px 0px",
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return [near, ref] as const;
}

export function HoursDay({
  dateStr,
  todayStr,
  visible,
  completed,
  missed,
  resolved,
  spot,
  justAdded,
  first,
  tagMap,
  readOnly,
  onOpen,
}: HoursDayData & {
  todayStr: string;
  /** The day the list opens at: drawn right away. */
  first: boolean;
  resolved: Resolved;
  /** The hour to open at ("HH:MM"), pointed out for a moment. */
  spot: string | null;
  /** The activity just put on this day, lit up for a moment. */
  justAdded: string | null;
  tagMap: TagMap;
  readOnly: boolean;
  onOpen: (inst: DayInstance) => void;
}) {
  const timeFormat = useTimeFormat();
  const now = useNowMinutes(dateStr === todayStr ? todayStr : null);
  /** The empty time that was tapped, in minutes. */
  const [slot, setSlot] = useState<number | null>(null);
  const [allChips, setAllChips] = useState(false);
  const [near, ref] = useNear(first);
  // How far a busy stretch has been scrolled, and how much of it shows.
  const wide = useRef<HTMLDivElement | null>(null);
  const [seen, setSeen] = useState<number | null>(null);

  const { timed, untimed } = useMemo(
    () => entriesOf({ dateStr, visible, completed, missed }, resolved),
    [visible, completed, missed, resolved, dateStr],
  );

  const at = spot === null ? null : Number(spot.slice(0, 2)) * 60 + Number(spot.slice(3));
  const [from, to] = gridHours(spot === null ? timed : [...timed, { start: spot, end: "" }], now);
  const y = (minutes: number) => ((minutes - from * 60) / 60) * PX;
  const blocks = layoutLanes(timed, (MIN_BLOCK / PX) * 60);
  const most = Math.max(1, ...blocks.map((b) => b.lanes));
  // Open a little before that hour, or where what's on then starts, so its name shows.
  const then = at === null ? undefined : blocks.find((b) => b.from <= at && b.to > at);
  const land = at === null ? 0 : Math.min(at - 90, Math.max(at - 7 * 60, (then?.from ?? at) - 15));
  const isNew = (inst: DayInstance) => justAdded !== null && inst.activity.id === justAdded;
  const chips = allChips || untimed.slice(MAX_CHIPS).some((u) => isNew(u.inst)) ? untimed : untimed.slice(0, MAX_CHIPS);
  const both = near ? clashes(timed) : [];

  useEffect(() => {
    const el = wide.current;
    if (!el || most * MIN_WIDTH <= el.clientWidth) return;
    // Rounded, so it only changes when another block comes into view.
    const look = () => setSeen(Math.round((el.scrollLeft + el.clientWidth) / 40) * 40);
    look();
    el.addEventListener("scroll", look, { passive: true });
    return () => el.removeEventListener("scroll", look);
  }, [near, most]);
  /** How many of the things on during this stretch are off to the right. */
  const hidden = (from: number, to: number) =>
    seen === null
      ? 0
      : // Less than half of it showing counts as out of sight.
        blocks.filter((b) => b.from < to && b.to > from && (b.lane + 0.5) * MIN_WIDTH > seen).length;

  return (
    <div className="flex flex-col gap-4">
      {untimed.length > 0 && (
        <div className="flex">
          <span
            id={`any-${dateStr}`}
            className="w-12 shrink-0 pt-2.5 text-[11px] leading-[14px] text-zinc-500"
          >
            Any
            <br />
            time
          </span>
          <ul
            aria-labelledby={`any-${dateStr}`}
            className="flex min-w-0 flex-1 flex-wrap gap-1.5 border-l-4 border-zinc-300 py-0.5 pl-2 dark:border-zinc-700"
          >
            {chips.map(({ inst, status }) => (
              <li key={inst.id} className="min-w-0 max-w-full">
                <button
                  type="button"
                  onClick={() => onOpen(inst)}
                  className={`flex min-h-10 max-w-full touch-manipulation items-center rounded-full border px-3.5 text-left text-sm font-medium ${chipLook(status, inst.isPriority)} ${isNew(inst) ? "just-added" : ""}`}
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
                  className="min-h-10 touch-manipulation rounded-full px-3 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                >
                  +{untimed.length - chips.length} more
                </button>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* The side has the hours, so everything lines up with it. */}
      <div ref={ref} className="relative mt-1.5 pl-12" style={{ height: (to - from) * PX }}>
        {at !== null && <span data-spot aria-hidden style={{ top: y(land) }} className="absolute left-0" />}
        {timed.filter((t) => isNew(t.data.inst)).slice(0, 1).map((t) => (
          <span key={t.key} data-just-added aria-hidden style={{ top: y(Number(t.start.slice(0, 2)) * 60 + Number(t.start.slice(3))) - 64 }} className="absolute left-0" />
        ))}
        {/* Where today opens once most of it is behind you (see DayList). */}
        {now !== null && now >= 13 * 60 && (
          <span data-now-anchor aria-hidden style={{ top: y(now - 180) }} className="absolute left-0" />
        )}
        {near && (
          <>
            <HourLabels from={from} to={to} px={PX} clashes={both} />
            {both.map((c) => (
              <ClashMark
                key={c.from}
                top={y(c.from)}
                height={y(c.to) - y(c.from)}
                at={c.from}
                count={c.count}
              />
            ))}
            {both.map((c) => {
              const n = hidden(c.from, c.to);
              return n > 0 ? (
                <button
                  key={c.from}
                  type="button"
                  aria-label={`Show ${n} more at this time`}
                  onClick={() =>
                    wide.current?.scrollTo({ left: wide.current.scrollWidth, behavior: "smooth" })
                  }
                  style={{ top: y(c.from) + 6 }}
                  className="absolute right-0 z-20 min-h-9 touch-manipulation rounded-l-full bg-amber-500 pl-3 pr-2 text-sm font-bold text-zinc-950"
                >
                  +{n} ›
                </button>
              ) : null;
            })}
            {/* The hours stay put; a busy stretch scrolls beside them. */}
            <div
              ref={wide}
              className="h-full overflow-x-auto overflow-y-hidden overscroll-x-contain [container-type:inline-size]"
            >
              <div
                className={`relative h-full border-b border-zinc-200 dark:border-zinc-800 ${HOUR_LINES}`}
                style={{ width: `max(100cqw, ${most * MIN_WIDTH}px)`, backgroundSize: `100% ${PX}px` }}
              >
                {now !== null && (
                  <span
                    aria-hidden
                    style={{ height: y(now) }}
                    className="absolute inset-x-0 top-0 bg-zinc-500/10"
                  />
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
                    <span className="sticky left-2">{formatTime(toHhmm(slot), timeFormat)}</span>
                  </span>
                )}
                {blocks.map(({ item, from: a, to: b, lane, lanes }) => {
                  const { inst, status } = item.data;
                  const height = Math.max(MIN_BLOCK, y(b) - y(a) - 2);
                  const place = inst.overridePlace ?? inst.activity.place;
                  const when = item.end
                    ? formatTimeRange(item.start, item.end, timeFormat)
                    : formatTime(item.start, timeFormat);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onOpen(inst)}
                      style={{
                        top: y(a) + 1,
                        height,
                        left: `calc(${lane} * ${widthOf(lanes)})`,
                        width: `calc(${widthOf(lanes)} - 2px)`,
                      }}
                      className={`absolute flex touch-manipulation overflow-clip rounded border-l-[3px] px-2 text-left text-xs leading-4 ${
                        height < 36 ? "items-center" : "items-start pt-1"
                      } ${blockLook(status, inst.isPriority)} ${isNew(inst) ? "just-added" : ""}`}
                    >
                      {/* A wide one keeps its name in view when the others are scrolled to. */}
                      <span
                        className={`sticky left-2 flex min-w-0 max-w-full ${height < 36 ? "gap-1.5" : "flex-col"}`}
                      >
                        <span
                          className={`max-w-full shrink-0 font-semibold ${height < 52 ? "truncate" : "break-words"}`}
                        >
                          {inst.overrideName ?? inst.activity.name}
                        </span>
                        {/* One short line beside something else has room for the name; where it
                        sits says when. */}
                        {(height >= 36 || lanes === 1) && (
                          <span suppressHydrationWarning className="min-w-0 max-w-full truncate opacity-80">
                            {when}
                            {place && height >= 36 && `, ${place}`}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
                {at !== null && slot === null && (
                  <span
                    key={spot}
                    aria-hidden
                    style={{ top: y(at), height: PX }}
                    className="spot pointer-events-none absolute inset-x-0 rounded border-2 border-zinc-900 dark:border-zinc-50"
                  />
                )}
                {now !== null && <NowLine top={y(now)} />}
              </div>
            </div>
          </>
        )}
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

/** Outlined, where a block with a time is filled in. */
function chipLook(status: OccurrenceStatus, top: boolean | undefined): string {
  if (status === "completed")
    return "border-transparent bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-900 dark:text-zinc-400";
  if (status === "missed") return "border-red-300 text-red-700 dark:border-red-900 dark:text-red-400";
  return top
    ? "border-sky-600 bg-sky-100 text-sky-950 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-50"
    : "border-zinc-400 hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-900";
}
