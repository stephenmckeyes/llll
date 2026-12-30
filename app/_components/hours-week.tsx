"use client";

// ---------------------------------------------------------------------------
// The Week view by the hour, shared by every calendar: seven days side by side
// on one grid to scale, so free time shows as empty space across the week.
// Multi-day events and things with no time sit above the grid.
// ---------------------------------------------------------------------------

import { addDays, format } from "date-fns";
import Link from "next/link";

import { gridHours, layoutLanes, type HourItem } from "@/lib/domain/day-hours";
import { layoutWeek, type WeekItem } from "@/lib/domain/week-layout";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useNowMinutes } from "@/lib/ui/use-now";

import { blockLook, HOUR_LINES, HourLabels, NowLine } from "./hour-grid";
import type { WeekViewProps } from "./week-board";

/** Pixels per hour, and the shortest a block gets: one line of small text. */
const PX = 36;
const MIN_BLOCK = 15;
/** Things with no time named per day before "+N". */
const MAX_ANY_TIME = 3;
/** Beside the hours: room for "10 AM". */
const COLUMNS = "ml-9 grid grid-cols-7";

export function HoursWeek({ weekStart, todayStr, items, linkDays = false, onOpen, onDay }: WeekViewProps) {
  const timeFormat = useTimeFormat();
  const { days, spans, laneCount } = layoutWeek(weekStart, items);
  const thisWeek = days.some((d) => d.date === todayStr);
  const now = useNowMinutes(thisWeek ? todayStr : null);
  const [y0, m0, d0] = weekStart.split("-").map(Number);
  const first = new Date(y0, m0 - 1, d0);

  const [from, to] = gridHours(items.flatMap((it) => it.slots), now);
  const y = (minutes: number) => ((minutes - from * 60) / 60) * PX;
  const anyTime = days.map((d) => d.items.filter((it) => !it.spanStart && it.slots.length === 0));
  const bar = "block w-full min-w-0 overflow-hidden whitespace-nowrap rounded-sm border-l-2 px-0.5 text-left text-[11px] leading-4";

  return (
    <div className="flex flex-col">
      <div className={COLUMNS}>
        {days.map((d, i) => {
          const date = addDays(first, i);
          const isToday = d.date === todayStr;
          const cls = "flex min-h-11 touch-manipulation flex-col items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-900";
          const body = (
            <>
              <span className="text-[11px] font-medium leading-4 text-zinc-500">{format(date, "EEE")}</span>
              <span
                className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-sm ${
                  isToday ? "bg-zinc-900 font-bold text-white dark:bg-zinc-50 dark:text-zinc-900" : "font-medium"
                }`}
              >
                {date.getDate()}
              </span>
            </>
          );
          const label = `Open ${format(date, "EEEE, MMMM d")}`;
          return linkDays ? (
            <Link key={d.date} href={`/?view=day&date=${d.date}`} aria-label={label} className={cls}>
              {body}
            </Link>
          ) : (
            <button key={d.date} type="button" onClick={() => onDay?.(d.date)} aria-label={label} className={cls}>
              {body}
            </button>
          );
        })}
      </div>

      {(spans.length > 0 || anyTime.some((a) => a.length > 0)) && (
        <div className={`${COLUMNS} gap-y-px pb-1.5`}>
          {spans.map((s) => (
            <Item
              key={s.item.activityId}
              onOpen={onOpen && (() => onOpen(s.item, true))}
              style={{ gridColumn: `${s.startCol + 1} / ${s.endCol + 2}`, gridRow: s.lane + 1 }}
              className={`${bar} ${blockLook(s.item.status, s.item.top)}`}
            >
              {s.item.name}
            </Item>
          ))}
          {anyTime.map((list, i) => (
            <div key={days[i].date} style={{ gridColumn: i + 1, gridRow: laneCount + 1 }} className="flex min-w-0 flex-col gap-px pr-px">
              {list.slice(0, list.length > MAX_ANY_TIME + 1 ? MAX_ANY_TIME : list.length).map((it) => (
                <Item key={it.id} onOpen={onOpen && (() => onOpen(it, false))} className={`${bar} ${blockLook(it.status, it.top)}`}>
                  {it.name}
                </Item>
              ))}
              {list.length > MAX_ANY_TIME + 1 && (
                <span className="px-0.5 text-[11px] leading-4 text-zinc-500">+{list.length - MAX_ANY_TIME}</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="relative mt-1.5" style={{ height: (to - from) * PX }}>
        <HourLabels from={from} to={to} px={PX} />
        <div
          className={`${COLUMNS} h-full border-b border-zinc-200 dark:border-zinc-800 ${HOUR_LINES}`}
          style={{ backgroundSize: `100% ${PX}px` }}
        >
          {days.map((d) => {
            const isToday = d.date === todayStr;
            const lanes = layoutLanes(
              d.items.flatMap((it): HourItem<WeekItem>[] =>
                it.slots.map((s, n) => ({ ...s, key: `${it.id}:${n}`, data: it }))
              ),
              (MIN_BLOCK / PX) * 60
            );
            return (
              <div
                key={d.date}
                className={`relative border-l border-zinc-200 dark:border-zinc-800 ${isToday ? "bg-zinc-500/10" : ""}`}
              >
                {/* The header above has the same link, by name. */}
                {linkDays ? (
                  <Link href={`/?view=day&date=${d.date}`} tabIndex={-1} aria-hidden className="absolute inset-0" />
                ) : (
                  <button type="button" tabIndex={-1} aria-hidden onClick={() => onDay?.(d.date)} className="absolute inset-0 h-full w-full" />
                )}
                {lanes.map(({ item, from: a, to: b, lane, lanes: n }) => {
                  const height = Math.max(MIN_BLOCK, y(b) - y(a) - 1);
                  return (
                    <Item
                      key={item.key}
                      onOpen={onOpen && (() => onOpen(item.data, false))}
                      style={{ top: y(a) + 1, height, left: `${(lane / n) * 100}%`, width: `calc(${100 / n}% - 1px)` }}
                      className={`absolute overflow-hidden rounded-sm border-l-2 px-0.5 text-left text-[11px] leading-[13px] ${blockLook(item.data.status, item.data.top)}`}
                    >
                      <span className={`block font-medium ${height < 28 ? "whitespace-nowrap" : ""}`}>
                        {item.data.name}
                      </span>
                      <span suppressHydrationWarning className={`sr-only ${height < 28 ? "" : "sm:not-sr-only"}`}>
                        {formatTime(item.start, timeFormat)}
                      </span>
                    </Item>
                  );
                })}
                {isToday && now !== null && <NowLine top={y(now)} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** A button on calendars that open things; on your own, the day under it takes the tap. */
function Item({
  onOpen,
  className,
  style,
  children,
}: {
  onOpen?: () => void;
  className: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return onOpen ? (
    <button type="button" onClick={onOpen} style={style} className={`${className} touch-manipulation`}>
      {children}
    </button>
  ) : (
    <span style={style} className={`${className} pointer-events-none`}>
      {children}
    </span>
  );
}
