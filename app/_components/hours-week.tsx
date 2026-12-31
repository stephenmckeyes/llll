"use client";

// ---------------------------------------------------------------------------
// The Week view by the hour, shared by every calendar: a small map of the week
// for finding free time. What's taken is a block of color, what's open says how
// long it is, and a tap opens that day at that hour (HoursDay), where the names are.
// ---------------------------------------------------------------------------

import { addDays, format } from "date-fns";
import Link from "next/link";
import { useState } from "react";

import { clashes, DAY, freeGaps, gridHours, layoutLanes, shortHours, toHhmm, type HourItem } from "@/lib/domain/day-hours";
import { layoutWeek, type WeekItem } from "@/lib/domain/week-layout";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useNowMinutes } from "@/lib/ui/use-now";

import { blockLook, HOUR_LINES, HourLabels, NowLine } from "./hour-grid";
import { LinkLoadingBar, LoadingBar, useGo } from "./loading-bar";
import type { WeekViewProps } from "./week-board";

/** Pixels per hour: a whole day fits on a phone. And the shortest a block gets. */
const PX = 23;
const MIN_BLOCK = 6;
/** Beside the hours: room for "10 AM". */
const COLUMNS = "ml-9 grid grid-cols-7";

export function HoursWeek({ weekStart, todayStr, items, linkDays = false, onOpen, onDay }: WeekViewProps) {
  const [going, go] = useGo();
  const timeFormat = useTimeFormat();
  const { days, spans } = layoutWeek(weekStart, items);
  const thisWeek = days.some((d) => d.date === todayStr);
  const now = useNowMinutes(thisWeek ? todayStr : null);
  // Lights up at once, while the day opens.
  const [tapped, setTapped] = useState<{ date: string; at: number } | null>(null);
  const [y0, m0, d0] = weekStart.split("-").map(Number);
  const first = new Date(y0, m0 - 1, d0);

  const [from, to] = gridHours(items.flatMap((it) => it.slots), now);
  const y = (minutes: number) => ((minutes - from * 60) / 60) * PX;
  const anyTime = days.map((d) => d.items.filter((it) => !it.spanStart && it.slots.length === 0).length);
  const href = (date: string) => `/?view=day&date=${date}`;

  function open(date: string, minutes: number) {
    const at = Math.floor(minutes / 30) * 30;
    setTapped({ date, at });
    if (linkDays) go(`${href(date)}&at=${toHhmm(at)}`);
    else onDay?.(date, toHhmm(at));
  }

  return (
    <div className="flex flex-col">
      {going && <LoadingBar />}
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
            <Link key={d.date} href={href(d.date)} aria-label={label} className={cls}>
              {body}
              <LinkLoadingBar />
            </Link>
          ) : (
            <button key={d.date} type="button" onClick={() => onDay?.(d.date)} aria-label={label} className={cls}>
              {body}
            </button>
          );
        })}
      </div>

      {spans.length > 0 && (
        <div className={`${COLUMNS} gap-y-px pb-1`}>
          {spans.map((s) => {
            const look = `block min-w-0 overflow-hidden whitespace-nowrap rounded-sm border-l-2 px-1 text-left text-[11px] leading-4 ${blockLook(s.item.status, s.item.top)}`;
            const style = { gridColumn: `${s.startCol + 1} / ${s.endCol + 2}`, gridRow: s.lane + 1 };
            return onOpen ? (
              <button key={s.item.activityId} type="button" onClick={() => onOpen(s.item, true)} style={style} className={`${look} touch-manipulation`}>
                {s.item.name}
              </button>
            ) : (
              <span key={s.item.activityId} style={style} className={look}>
                {s.item.name}
              </span>
            );
          })}
        </div>
      )}

      {/* What has no hour can't be on the map, so it's counted here. */}
      {anyTime.some((n) => n > 0) && (
        <div className="relative pb-1">
          <span aria-hidden className="absolute left-0 top-px text-[10px] leading-[9px] text-zinc-500">
            Any
            <br />
            time
          </span>
          <div className={COLUMNS}>
            {anyTime.map((n, i) => (
              <span key={days[i].date} className="text-center text-[11px] font-medium leading-5 text-zinc-600 dark:text-zinc-400">
                {n > 0 && (
                  <span role="img" aria-label={`${n} at any time`} className="mx-0.5 block rounded-sm border border-dashed border-zinc-400 dark:border-zinc-600">
                    {n}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="relative mt-1.5" style={{ height: (to - from) * PX }}>
        <HourLabels from={from} to={to} px={PX} every={2} />
        <div
          className={`${COLUMNS} h-full border-b border-zinc-200 dark:border-zinc-800 ${HOUR_LINES}`}
          style={{ backgroundSize: `100% ${PX * 2}px` }}
        >
          {days.map((d, i) => {
            const isToday = d.date === todayStr;
            const slots = d.items.flatMap((it) => it.slots);
            const timed = d.items.flatMap((it): HourItem<WeekItem>[] =>
              it.slots.map((s, n) => ({ ...s, key: `${it.id}:${n}`, data: it, quiet: it.status !== "pending" }))
            );
            const lanes = layoutLanes(timed, (MIN_BLOCK / PX) * 60);
            const both = clashes(timed);
            // Free time is worth pointing out while it can still be used.
            const start = isToday && now !== null ? Math.max(now, from * 60) : from * 60;
            const gaps = d.date < todayStr ? [] : freeGaps(slots, start, Math.min(to * 60, DAY));
            const say = (list: Array<[number, number]>) =>
              list
                .map(([a, b]) => `${formatTime(toHhmm(a), timeFormat)} to ${formatTime(toHhmm(b), timeFormat)}`)
                .join(", ");
            const spoken = say(gaps);
            const overlaps = say(both.map((c) => [c.from, c.to]));
            return (
              <button
                key={d.date}
                type="button"
                suppressHydrationWarning
                aria-label={`${format(addDays(first, i), "EEEE")} by the hour.${overlaps ? ` Overlap ${overlaps}.` : ""}${spoken ? ` Free ${spoken}.` : ""}`}
                onClick={(e) => {
                  // A keyboard has no "where": the first free time, or the top.
                  const at = e.detail
                    ? from * 60 + ((e.clientY - e.currentTarget.getBoundingClientRect().top) / PX) * 60
                    : (gaps[0]?.[0] ?? from * 60);
                  open(d.date, at);
                }}
                className={`relative block touch-manipulation border-l border-zinc-200 hover:bg-zinc-500/10 dark:border-zinc-800 ${isToday ? "bg-zinc-500/10" : ""}`}
              >
                {lanes.map(({ item, from: a, to: b, lane, lanes: n }) => {
                  const height = Math.max(MIN_BLOCK, y(b) - y(a) - 1);
                  return (
                    <span
                      key={item.key}
                      title={item.data.name}
                      style={{ top: y(a) + 1, height, left: `${(lane / n) * 100}%`, width: `calc(${100 / n}% - 1px)` }}
                      className={`absolute overflow-hidden rounded-sm border-l-2 text-left ${weekLook(item.data)}`}
                    >
                      {/* Room for a name only on a wide screen. */}
                      {height >= 15 && (
                        <span className="hidden truncate px-0.5 text-[11px] leading-[14px] sm:block">{item.data.name}</span>
                      )}
                    </span>
                  );
                })}
                {/* Two things at once: the same amber as on the day. */}
                {both.map((c) => (
                  <span
                    key={`c${c.from}`}
                    aria-hidden
                    style={{ top: y(c.from) - 1, height: Math.max(MIN_BLOCK, y(c.to) - y(c.from)) + 2 }}
                    className="absolute inset-x-0 z-[5] rounded-sm border-2 border-amber-500"
                  />
                ))}
                {gaps.map(([a, b]) => (
                  <span
                    key={a}
                    aria-hidden
                    suppressHydrationWarning
                    style={{ top: y(a), height: y(b) - y(a) }}
                    className="absolute inset-x-0 flex items-center justify-center text-[11px] tabular-nums text-zinc-500"
                  >
                    {/* Its own patch of page, so an hour line doesn't strike it out. */}
                    <span className="rounded bg-white px-0.5 leading-tight dark:bg-zinc-950">{shortHours(b - a)}</span>
                  </span>
                ))}
                {tapped?.date === d.date && (
                  <span
                    aria-hidden
                    style={{ top: y(tapped.at), height: PX }}
                    className="absolute inset-x-0 z-10 rounded-sm border-2 border-zinc-900 dark:border-zinc-50"
                  />
                )}
                {isToday && now !== null && <NowLine top={y(now)} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The same colors as a day's blocks, a step stronger: there's no text on them to read. */
function weekLook(item: WeekItem): string {
  if (item.status === "pending")
    return item.top
      ? "border-sky-700 bg-sky-400 text-sky-950 dark:border-sky-300 dark:bg-sky-700 dark:text-sky-50"
      : "border-zinc-700 bg-zinc-400 text-zinc-950 dark:border-zinc-300 dark:bg-zinc-600 dark:text-zinc-50";
  return blockLook(item.status, item.top);
}
