// ---------------------------------------------------------------------------
// The bar at the bottom of the Calendar, Streaks and Total View: Day, Week,
// Month and Year, with the other two behind "⋯". The same bar on all three, so
// going to one of them never changes how you get back.
// ---------------------------------------------------------------------------

import Link from "next/link";

import { SectionMenu } from "./section-menu";
import { TabPending } from "./tab-pending";

const VIEWS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

export function ViewBar({
  current,
  date,
  children,
}: {
  /** Day / week / month / year, or which of the pages behind "⋯" this is. */
  current: string;
  /** Carried along, so changing view stays near the same day. */
  date: string;
  /** A row of the page's own tabs, above the bar. */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      {children}
      <div className="flex gap-1">
        {/* Right to left, so Day sits nearest the thumb (asked for this way round). */}
        <nav
          className="flex min-w-0 flex-1 flex-row-reverse gap-1 rounded-md border border-zinc-200 p-0.5 dark:border-zinc-800"
          aria-label="Calendar view"
        >
          {VIEWS.map((v) => (
            <ViewTab
              key={v.value}
              label={v.label}
              href={`/?view=${v.value}&date=${date}`}
              active={v.value === current}
              tall
            />
          ))}
        </nav>
        <SectionMenu date={date} current={current} />
      </div>
    </div>
  );
}

export function ViewTab({
  label,
  href,
  active,
  tall = false,
}: {
  label: string;
  href: string;
  active: boolean;
  tall?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 touch-manipulation items-center justify-center rounded text-center transition-colors ${
        tall ? "min-h-10 px-1 text-sm font-semibold" : "min-h-8 px-3 text-xs font-medium"
      } ${
        active
          ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
          : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
      }`}
    >
      {label}
      <TabPending />
    </Link>
  );
}
