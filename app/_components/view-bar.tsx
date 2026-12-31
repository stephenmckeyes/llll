// ---------------------------------------------------------------------------
// The bar at the bottom of every calendar: yours, a friend's and a group's.
// Day, Week, Month and Year, with Total View and Streaks behind "⋯". On Streaks
// the same four places say how far back it looks, with Custom instead of Year.
//
// Your own goes by address, so it's made of links. A friend's or a group's stays
// on its page: pass onView and onPage and it's made of buttons.
// ---------------------------------------------------------------------------

import Link from "next/link";

import { SectionMenu, type BarPage } from "./section-menu";
import { TabPending } from "./tab-pending";

const CALENDAR = ["day", "week", "month", "year"] as const;
const STREAKS = ["day", "week", "month", "custom"] as const;
export type CalendarView = (typeof CALENDAR)[number];
export type StreaksView = (typeof STREAKS)[number];

const NAME: Record<CalendarView | StreaksView, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year",
  custom: "Custom",
};

export function ViewBar({
  page,
  current = null,
  date,
  onView,
  onPage,
}: {
  page: BarPage;
  /** The view being looked at; Total View has none. */
  current?: string | null;
  /** Carried along, so changing view stays near the same day. */
  date: string;
  onView?: (view: CalendarView | StreaksView) => void;
  onPage?: (page: BarPage) => void;
}) {
  const views = page === "grid" ? STREAKS : CALENDAR;
  // All time is one of Streaks' custom stretches.
  const active = page === "grid" && current === "total" ? "custom" : current;
  const hrefOf = (v: string) =>
    page === "grid" ? `/?view=grid&range=${v}&date=${date}` : `/?view=${v}&date=${date}`;
  return (
    <div className="flex gap-1">
      {/* Right to left, so Day sits nearest the thumb (asked for this way round). */}
      <nav
        className="flex min-w-0 flex-1 flex-row-reverse gap-1 rounded-md border border-zinc-200 p-0.5 dark:border-zinc-800"
        aria-label={page === "grid" ? "How far back" : "Calendar view"}
      >
        {views.map((v) => {
          const look = `flex min-h-10 flex-1 touch-manipulation items-center justify-center rounded px-1 text-center text-sm font-semibold transition-colors ${
            v === active
              ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
              : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
          }`;
          return onView ? (
            <button key={v} type="button" aria-pressed={v === active} onClick={() => onView(v)} className={look}>
              {NAME[v]}
            </button>
          ) : (
            <Link key={v} href={hrefOf(v)} aria-current={v === active ? "page" : undefined} className={look}>
              {NAME[v]}
              <TabPending />
            </Link>
          );
        })}
      </nav>
      {/* A public calendar is only that: nowhere else to go. */}
      {(onPage || !onView) && <SectionMenu date={date} current={page} onPage={onPage} />}
    </div>
  );
}
