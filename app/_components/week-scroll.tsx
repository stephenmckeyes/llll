"use client";

// ---------------------------------------------------------------------------
// The Week view: weeks one under the other, to scroll through like days, months
// and years. Shared by every calendar; each brings its own data and says what a
// tap does.
// ---------------------------------------------------------------------------

import { addDays, format, startOfWeek } from "date-fns";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { WeekItem } from "@/lib/domain/week-layout";
import { WEEK_VIEW_AHEAD, WEEK_VIEW_BACK } from "@/lib/domain/day-window";
import { useHours } from "@/lib/ui/hours-mode";
import { useLandOn } from "@/lib/ui/use-land-on";

import { DateField } from "./date-field";
import { IncompleteButton, type IncompleteInfo } from "./incomplete-button";
import { LoadingBar, useGo } from "./loading-bar";
import { WeekBoard, type WeekViewProps } from "./week-board";

const NONE: WeekItem[] = [];
const BUTTON =
  "tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900";

export function WeekScroll({
  week,
  items,
  todayStr,
  tagMap,
  linkDays,
  onOpen,
  onDay,
  incompleteInfo,
  chipsSlot,
  fillHeight = false,
  onOutside,
}: Omit<WeekViewProps, "weekStart"> & {
  /** Any day of the week to open at. */
  week: string;
  /** Leave out on calendars that show it elsewhere. */
  incompleteInfo?: IncompleteInfo;
  chipsSlot?: React.ReactNode;
  /** Fill the parent (its own page), instead of a fixed part of a longer page. */
  fillHeight?: boolean;
  /** A week further away than what's drawn. On your own calendar the page loads it. */
  onOutside?: (date: string) => void;
}) {
  const [going, push] = useGo();
  const list = useRef<HTMLDivElement>(null);
  const hours = useHours();
  const opened = monday(week);
  const [current, setCurrent] = useState(opened);
  const [wasOpened, setWasOpened] = useState(opened);
  if (wasOpened !== opened) {
    setWasOpened(opened);
    setCurrent(opened);
  }

  const weeks = useMemo(() => {
    const from = toDate(opened);
    return Array.from({ length: WEEK_VIEW_BACK + WEEK_VIEW_AHEAD + 1 }, (_, i) =>
      ymd(addDays(from, (i - WEEK_VIEW_BACK) * 7))
    );
  }, [opened]);
  const byWeek = useMemo(() => {
    const map = new Map<string, WeekItem[]>();
    for (const it of items) {
      const key = monday(it.date);
      const inWeek = map.get(key);
      if (inWeek) inWeek.push(it);
      else map.set(key, [it]);
    }
    return map;
  }, [items]);

  // List | Hours changes every week's height: stay on the one being looked at.
  const [anchor, setAnchor] = useState({ opened, hours, at: opened });
  if (anchor.opened !== opened || anchor.hours !== hours) {
    setAnchor({ opened, hours, at: anchor.opened !== opened ? opened : current });
  }
  useLandOn(list, `[data-week="${anchor.at}"]`, `${anchor.at} ${hours}`);

  // The week at the top is the one in the bar.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const top = el.getBoundingClientRect().top;
        let at: string | undefined;
        for (const s of el.querySelectorAll<HTMLElement>("[data-week]")) {
          if (at && s.getBoundingClientRect().top - top > 12) break;
          at = s.dataset.week;
        }
        if (at) setCurrent(at);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
    };
  }, []);

  // On your own calendar the address keeps up, so Back and refresh come back here.
  const own = !onOutside;
  useEffect(() => {
    if (!own) return;
    const url = new URL(window.location.href);
    if (monday(url.searchParams.get("date") ?? todayStr) === current) return;
    url.searchParams.set("date", current);
    window.history.replaceState(window.history.state, "", url.toString());
  }, [own, current, todayStr]);

  const go = useCallback(
    (date: string) => {
      const key = monday(date);
      const el = list.current;
      const to = el?.querySelector<HTMLElement>(`[data-week="${key}"]`);
      if (el && to) {
        el.scrollTo({ top: el.scrollTop + to.getBoundingClientRect().top - el.getBoundingClientRect().top });
      } else if (onOutside) onOutside(key);
      else push(`/?view=week&date=${key}`);
    },
    [push, onOutside]
  );
  const step = (n: number) => go(ymd(addDays(toDate(current), n * 7)));

  return (
    <div className={`flex flex-col gap-3 ${fillHeight ? "min-h-0 flex-1" : ""}`}>
      {going && <LoadingBar />}
      <div className="flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-x-2">
        <button type="button" onClick={() => step(-1)} aria-label="Previous week" className={BUTTON}>
          ←
        </button>
        <DateField
          value={current}
          label={weekLabel(current)}
          title="Go to a date"
          width="w-[10.5rem]"
          onChange={(v) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(v)) go(v);
          }}
        />
        <button type="button" onClick={() => step(1)} aria-label="Next week" className={BUTTON}>
          →
        </button>
        <button type="button" onClick={() => go(todayStr)} className={`${BUTTON} !text-xs text-zinc-600 dark:text-zinc-400`}>
          Today
        </button>
        {incompleteInfo && <IncompleteButton info={incompleteInfo} />}
        {chipsSlot && <div className="ml-auto shrink-0">{chipsSlot}</div>}
      </div>

      <div
        ref={list}
        style={{ overflowAnchor: "none" }}
        className={`touch-pan-y overflow-y-auto overflow-x-hidden overscroll-contain pr-2 ${
          fillHeight ? "min-h-0 flex-1" : "h-[60vh] min-h-[20rem] sm:h-[68vh]"
        }`}
      >
        <div className="flex flex-col gap-6">
          <MoreWeeks onClick={() => go(ymd(addDays(toDate(weeks[0]), -7)))}>Earlier weeks</MoreWeeks>
          {weeks.map((w) => (
            <section key={w} data-week={w} aria-label={weekLabel(w)} className="flex flex-col gap-1.5">
              <h2 suppressHydrationWarning className="text-sm font-medium text-zinc-500">
                {weekLabel(w)}
              </h2>
              <WeekBoard
                weekStart={w}
                todayStr={todayStr}
                items={byWeek.get(w) ?? NONE}
                tagMap={tagMap}
                linkDays={linkDays}
                onOpen={onOpen}
                onDay={onDay}
              />
            </section>
          ))}
          <MoreWeeks onClick={() => go(ymd(addDays(toDate(weeks[weeks.length - 1]), 7)))}>Later weeks</MoreWeeks>
        </div>
      </div>
    </div>
  );
}

function MoreWeeks({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 shrink-0 rounded-md border border-dashed border-zinc-300 text-sm text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
    >
      {children}
    </button>
  );
}

function weekLabel(start: string): string {
  const a = toDate(start);
  return `${format(a, "MMM d")} – ${format(addDays(a, 6), "MMM d, yyyy")}`;
}
function monday(date: string): string {
  return ymd(startOfWeek(toDate(date), { weekStartsOn: 1 }));
}
function ymd(d: Date): string {
  return format(d, "yyyy-MM-dd");
}
function toDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
