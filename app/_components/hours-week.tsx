"use client";

// ---------------------------------------------------------------------------
// The Week view by the hour, shared by every calendar: a row per day with its
// busy hours as a bar, all on one scale, so gaps and patterns line up down the
// week. What each block is sits right under it.
// ---------------------------------------------------------------------------

import { addDays, format } from "date-fns";
import Link from "next/link";

import { SwipeNav } from "@/app/_components/swipe-nav";
import { hourRange, layoutLanes, toHhmm, type HourItem } from "@/lib/domain/day-hours";
import { tagColorFor, tagDotClasses, type TagMap } from "@/lib/domain/tags";
import { layoutWeek, type WeekItem } from "@/lib/domain/week-layout";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useNowMinutes } from "@/lib/ui/use-now";

/** Things named under a day's bar before "+N more". */
const MAX_LINES = 4;

export type WeekViewProps = {
  /** First day shown, yyyy-MM-dd. */
  weekStart: string;
  todayStr: string;
  items: WeekItem[];
  tagMap: TagMap;
  linkDays?: boolean;
  /** Open an occurrence. `whole` = tapped a multi-day bar, not one day of it. */
  onOpen?: (item: WeekItem, whole: boolean) => void;
  onDay?: (date: string) => void;
  /** Swipe handlers; without them a swipe clicks the DateNavigator arrows. */
  onPrev?: () => void;
  onNext?: () => void;
};

export function HoursWeek({
  weekStart,
  todayStr,
  items,
  tagMap,
  linkDays = false,
  onOpen,
  onDay,
  onPrev,
  onNext,
}: WeekViewProps) {
  const timeFormat = useTimeFormat();
  const now = useNowMinutes(todayStr);
  const { days } = layoutWeek(weekStart, items);
  const [y, m, d] = weekStart.split("-").map(Number);
  const first = new Date(y, m - 1, d);

  const [from, to] = hourRange(items.flatMap((it) => it.slots));
  const at = (minutes: number) =>
    `${Math.max(0, Math.min(100, ((minutes / 60 - from) / (to - from)) * 100))}%`;
  const step = to - from > 12 ? 4 : 2;
  const marks: number[] = [];
  for (let h = Math.ceil(from / step) * step; h <= to - step / 2; h += step) marks.push(h);
  const color = (it: WeekItem) =>
    it.tags[0] ? tagDotClasses(tagColorFor(it.tags[0], tagMap)) : "bg-zinc-500";

  return (
    <SwipeNav clickNav={!onPrev} onPrev={onPrev} onNext={onNext} className="flex flex-col">
      <div aria-hidden className="ml-[3.25rem] mr-2 h-5">
        <div className="relative">
          {marks.map((h) => (
            <span
              key={h}
              suppressHydrationWarning
              style={{ left: at(h * 60) }}
              className="absolute whitespace-nowrap text-[11px] tabular-nums text-zinc-500"
            >
              {formatTime(toHhmm(h * 60), timeFormat).replace(":00", "")}
            </span>
          ))}
        </div>
      </div>
      {days.map((day, i) => {
        const date = addDays(first, i);
        const isToday = day.date === todayStr;
        const lanes = layoutLanes(
          day.items.flatMap((it): HourItem<WeekItem>[] =>
            it.slots.map((s, n) => ({ ...s, key: `${it.id}:${n}`, data: it }))
          )
        );
        const shown = day.items.length > MAX_LINES + 1 ? day.items.slice(0, MAX_LINES) : day.items;
        const more = day.items.length - shown.length;
        const label = (
          <>
            <span className="text-[11px] font-medium text-zinc-500">{format(date, "EEE")}</span>
            <span className={`text-lg leading-6 ${isToday ? "font-bold" : "font-medium"}`}>
              {date.getDate()}
            </span>
          </>
        );
        const labelCls = "flex w-10 shrink-0 flex-col items-center";
        const line = (it: WeekItem) => {
          const body = (
            <>
              {it.time && (
                <>
                  <span aria-hidden className={`mt-[7px] h-2 w-2 shrink-0 rounded-sm ${color(it)}`} />
                  <span suppressHydrationWarning className="shrink-0 tabular-nums text-zinc-500">
                    {formatTime(it.time, timeFormat)}
                  </span>
                </>
              )}
              <span
                className={`min-w-0 truncate ${
                  it.status === "completed"
                    ? "text-zinc-500 line-through"
                    : it.status === "missed"
                      ? "text-red-700 dark:text-red-400"
                      : it.time
                        ? "font-medium"
                        : ""
                }`}
              >
                {it.name}
                {it.slots.length > 1 && <span className="font-normal text-zinc-500"> ×{it.slots.length}</span>}
                {it.spanLabel && <span className="text-zinc-500"> ({it.spanLabel})</span>}
              </span>
            </>
          );
          const cls = "flex max-w-full items-start gap-1.5 text-left";
          return (
            <li key={it.id} className="min-w-0 max-w-full">
              {onOpen ? (
                <button type="button" onClick={() => onOpen(it, false)} className={`${cls} min-h-8 touch-manipulation`}>
                  {body}
                </button>
              ) : (
                <span className={cls}>{body}</span>
              )}
            </li>
          );
        };
        const body = (
          <div className="min-w-0 flex-1 py-1">
            <div className="relative h-6 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-900">
              {marks.map((h) => (
                <span
                  key={h}
                  aria-hidden
                  style={{ left: at(h * 60) }}
                  className="absolute inset-y-0 w-px bg-white dark:bg-zinc-950"
                />
              ))}
              {lanes.map((l) => (
                <span
                  key={l.item.key}
                  aria-hidden
                  style={{
                    left: at(l.from),
                    width: `max(4px, calc(${at(l.to)} - ${at(l.from)} - 1px))`,
                    top: `${(l.lane / l.lanes) * 100}%`,
                    height: `${100 / l.lanes}%`,
                  }}
                  className={`absolute rounded-sm ${color(l.item.data)} ${
                    l.item.data.status === "pending" ? "" : "opacity-40"
                  }`}
                />
              ))}
              {isToday && now !== null && now >= from * 60 && now <= to * 60 && (
                <span
                  role="img"
                  aria-label="Now"
                  style={{ left: at(now) }}
                  className="absolute inset-y-0 w-0.5 bg-red-600 dark:bg-red-400"
                />
              )}
            </div>
            {day.items.length > 0 && (
              <ul className="mt-1 flex flex-wrap gap-x-4 text-sm leading-6">
                {shown.map(line)}
                {more > 0 && (
                  <li className="text-zinc-500">
                    {onDay ? (
                      <button type="button" onClick={() => onDay(day.date)} className="min-h-8 touch-manipulation">
                        +{more} more
                      </button>
                    ) : (
                      `+${more} more`
                    )}
                  </li>
                )}
              </ul>
            )}
          </div>
        );
        const row = `flex min-h-14 gap-3 border-t border-zinc-200 px-2 py-1.5 dark:border-zinc-800 ${
          isToday ? "bg-zinc-50 dark:bg-zinc-900/50" : ""
        }`;
        return linkDays ? (
          <Link
            key={day.date}
            href={`/?view=day&date=${day.date}`}
            className={`${row} touch-manipulation active:bg-zinc-200 dark:active:bg-zinc-800`}
          >
            <span className={labelCls}>{label}</span>
            {body}
          </Link>
        ) : (
          <div key={day.date} className={row}>
            <button
              type="button"
              onClick={() => onDay?.(day.date)}
              aria-label={`Open ${format(date, "EEEE, MMMM d")}`}
              className={`${labelCls} touch-manipulation`}
            >
              {label}
            </button>
            {body}
          </div>
        );
      })}
    </SwipeNav>
  );
}
