"use client";

// ---------------------------------------------------------------------------
// WeekBoard — one week, shared by every calendar (personal, friend, community).
// WeekScroll stacks them. Phones get stacked days (one row per day, full names + times);
// wider screens get the 7-column grid with multi-day bars across it. By the
// hour, both get HoursWeek.
//
// Surfaces only say what a tap does:
//   - personal: `linkDays` → a day opens that day's Day view.
//   - friend / community: `onOpen` opens an occurrence, `onDay` jumps to a day.
// Sorting, multi-day lanes and looks live here so calendars can't drift.
// ---------------------------------------------------------------------------

import { addDays, format } from "date-fns";
import Link from "next/link";
import { memo } from "react";

import { HoursWeek } from "@/app/_components/hours-week";
import { LinkLoadingBar } from "@/app/_components/loading-bar";
import { TagDotRow } from "@/app/_components/tag-chip";
import { WeekBannerPill } from "@/app/_components/week-banner";
import type { TagMap } from "@/lib/domain/tags";
import { layoutWeek, type WeekItem } from "@/lib/domain/week-layout";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useHours } from "@/lib/ui/hours-mode";

const LANE_H = 18; // px per multi-day lane (bar + gap)
const LANES_TOP = 44; // px: weekday + date header above the lanes
const STACK_MAX = 3; // items per stacked day before "+N more"

export type WeekViewProps = {
  /** First day shown, yyyy-MM-dd. */
  weekStart: string;
  todayStr: string;
  items: WeekItem[];
  tagMap: TagMap;
  linkDays?: boolean;
  /** Open an occurrence. `whole` = tapped a multi-day bar, not one day of it. */
  onOpen?: (item: WeekItem, whole: boolean) => void;
  /** `at` ("HH:MM") = tapped an hour, not just the day. */
  onDay?: (date: string, at?: string) => void;
};

export const WeekBoard = memo(function WeekBoard(props: WeekViewProps) {
  return useHours() ? <HoursWeek {...props} /> : <WeekList {...props} />;
});

function WeekList({
  weekStart,
  todayStr,
  items,
  tagMap,
  linkDays = false,
  onOpen,
  onDay,
}: WeekViewProps) {
  const timeFormat = useTimeFormat();
  const { days, spans, laneCount } = layoutWeek(weekStart, items);
  const first = parse(weekStart);

  return (
    <>
      {/* Phones: stacked days. */}
      <div className="flex flex-col sm:hidden">
        {days.map((d, i) => {
          const date = addDays(first, i);
          const isToday = d.date === todayStr;
          const shown =
            d.items.length > STACK_MAX + 1 ? d.items.slice(0, STACK_MAX) : d.items;
          const more = d.items.length - shown.length;
          const rowCls = `flex min-h-12 gap-3 border-t border-zinc-200 px-2 py-1.5 first:border-t-0 dark:border-zinc-800 ${
            isToday ? "rounded-md bg-zinc-100 dark:bg-zinc-900" : ""
          }`;
          const label = (
            <>
              <span className="text-[11px] font-medium text-zinc-500">
                {format(date, "EEE")}
              </span>
              <span className={`text-lg leading-6 ${isToday ? "font-bold" : "font-medium"}`}>
                {date.getDate()}
              </span>
            </>
          );
          const labelCls = "flex w-10 shrink-0 flex-col items-center";
          const lines = shown.map((it) => (
            <li key={it.id} className="min-w-0">
              {onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(it, false)}
                  className="block min-h-9 w-full touch-manipulation rounded text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <StackLine item={it} tagMap={tagMap} time={it.time && formatTime(it.time, timeFormat)} />
                </button>
              ) : (
                <StackLine item={it} tagMap={tagMap} time={it.time && formatTime(it.time, timeFormat)} />
              )}
            </li>
          ));
          const list = (
            <ul className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
              {lines}
              {more > 0 && (
                <li className="text-xs text-zinc-500">
                  {onDay ? (
                    <button
                      type="button"
                      onClick={() => onDay(d.date)}
                      className="min-h-9 touch-manipulation"
                    >
                      +{more} more
                    </button>
                  ) : (
                    `+${more} more`
                  )}
                </li>
              )}
            </ul>
          );
          return linkDays ? (
            <Link
              key={d.date}
              href={`/?view=day&date=${d.date}`}
              className={`${rowCls} touch-manipulation active:bg-zinc-200 dark:active:bg-zinc-800`}
            >
              <span className={labelCls}>{label}</span>
              {list}
              <LinkLoadingBar />
            </Link>
          ) : (
            <div key={d.date} className={rowCls}>
              <button
                type="button"
                onClick={() => onDay?.(d.date)}
                aria-label={`Open ${format(date, "EEEE, MMMM d")}`}
                className={`${labelCls} touch-manipulation`}
              >
                {label}
              </button>
              {list}
            </div>
          );
        })}
      </div>

      {/* Wider screens: 7 columns, multi-day bars overlaid across them. */}
      <div className="relative hidden sm:block">
        <div className="grid grid-cols-7 gap-1">
          {days.map((d, i) => {
            const date = addDays(first, i);
            const isToday = d.date === todayStr;
            const cls = `flex min-h-[7rem] min-w-0 flex-col gap-1 rounded-md border p-1 ${
              isToday
                ? "border-zinc-900 dark:border-zinc-50"
                : "border-zinc-200 dark:border-zinc-800"
            }`;
            const singles = d.items.filter((it) => !it.spanStart);
            const head = (
              <>
                <span className="block text-[11px] font-medium leading-4 text-zinc-500">
                  {format(date, "EEE")}
                </span>
                <span
                  className={`block text-sm ${
                    isToday ? "font-semibold" : "text-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {date.getDate()}
                </span>
              </>
            );
            const body = (
              <>
                {laneCount > 0 && <div aria-hidden style={{ height: laneCount * LANE_H }} />}
                {singles.length > 0 ? (
                  <ul className="flex min-w-0 flex-col gap-0.5">
                    {singles.map((it) => {
                      const pill = (
                        <WeekBannerPill
                          name={it.name}
                          firstTime={it.time && formatTime(it.time, timeFormat)}
                          tags={it.tags}
                          status={it.status}
                          top={it.top}
                          tagMap={tagMap}
                        />
                      );
                      return (
                        <li key={it.id} className="min-w-0">
                          {onOpen ? (
                            <button
                              type="button"
                              onClick={() => onOpen(it, false)}
                              className="block w-full min-w-0 text-left"
                            >
                              {pill}
                            </button>
                          ) : (
                            pill
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  laneCount === 0 && (
                    <div className="flex flex-1 items-center justify-center text-xs text-zinc-300 dark:text-zinc-700">
                      —
                    </div>
                  )
                )}
              </>
            );
            return linkDays ? (
              <Link
                key={d.date}
                href={`/?view=day&date=${d.date}`}
                className={`${cls} touch-manipulation transition-colors hover:bg-zinc-50 active:bg-zinc-100 dark:hover:bg-zinc-900 dark:active:bg-zinc-800`}
              >
                <span className="text-center">{head}</span>
                {body}
                <LinkLoadingBar />
              </Link>
            ) : (
              <div key={d.date} className={cls}>
                <button
                  type="button"
                  onClick={() => onDay?.(d.date)}
                  aria-label={`Open ${format(date, "EEEE, MMMM d")}`}
                  className="rounded text-center hover:bg-zinc-100 dark:hover:bg-zinc-900"
                >
                  {head}
                </button>
                {body}
              </div>
            );
          })}
        </div>

        {spans.length > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-1"
            style={{ top: LANES_TOP, gridAutoRows: `${LANE_H}px` }}
          >
            {spans.map((s) => {
              const cls = `mx-0.5 h-4 overflow-hidden truncate bg-zinc-900 px-1 text-left text-[11px] font-medium leading-4 text-white dark:bg-zinc-50 dark:text-zinc-900 ${
                s.continuesLeft ? "rounded-l-none" : "rounded-l"
              } ${s.continuesRight ? "rounded-r-none" : "rounded-r"}`;
              const style = {
                gridColumn: `${s.startCol + 1} / span ${s.endCol - s.startCol + 1}`,
                gridRowStart: s.lane + 1,
              };
              return onOpen ? (
                <button
                  key={s.item.activityId}
                  type="button"
                  title={s.item.name}
                  onClick={() => onOpen(s.item, true)}
                  style={style}
                  className={`pointer-events-auto ${cls}`}
                >
                  {s.item.name}
                </button>
              ) : (
                <div key={s.item.activityId} title={s.item.name} style={style} className={cls}>
                  {s.item.name}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

function StackLine({
  item,
  tagMap,
  time,
}: {
  item: WeekItem;
  tagMap: TagMap;
  time: string | null;
}) {
  const done = item.status === "completed";
  const missed = item.status === "missed";
  const right = missed ? "Missed" : item.spanLabel ?? time;
  return (
    <span className={`flex min-h-6 items-center gap-2 text-sm ${item.top && !done ? "border-l-4 border-sky-500 pl-2" : ""}`}>
      <span
        className={`activity-title min-w-0 break-words ${
          done
            ? "text-zinc-500 line-through"
            : missed
              ? "text-red-700 dark:text-red-400"
              : "font-medium"
        }`}
      >
        {item.name}
      </span>
      {item.tags.length > 0 && (
        <TagDotRow names={item.tags} tags={tagMap} dotClassName="h-1.5 w-1.5" max={3} />
      )}
      {right && (
        <span
          suppressHydrationWarning
          className={`ml-auto shrink-0 text-xs tabular-nums ${
            missed ? "text-red-700 dark:text-red-400" : "text-zinc-500"
          }`}
        >
          {right}
        </span>
      )}
    </span>
  );
}

function parse(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}
