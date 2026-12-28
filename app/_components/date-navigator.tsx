"use client";

// ---------------------------------------------------------------------------
// DateNavigator — friendly date label on top, [← input → Today] row below.
//
// The arrows sit immediately to the left/right of the native date input,
// which has a fixed visual width regardless of the date it shows. So the
// arrows stay in EXACTLY the same screen position when the user clicks
// repeatedly to step day-by-day — long date strings like "Saturday, May 23"
// vs "Friday, May 22" no longer push them around.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { IncompleteButton, type IncompleteInfo } from "./incomplete-button";

type ViewKind = "day" | "week" | "month" | "year";

export function DateNavigator({
  view,
  currentDate,
  prevDate,
  nextDate,
  label,
  incompleteInfo,
  chipsSlot,
}: {
  view: ViewKind;
  currentDate: string;
  prevDate: string;
  nextDate: string;
  label: string;
  incompleteInfo: IncompleteInfo;
  /** Optional accessory node — the Calendar's Timeline + Filters
   *  chips get rendered here so they sit on the same visual line
   *  as the date + Today button ("space is better used" per user
   *  spec). Right-aligned via ml-auto within the control row. */
  chipsSlot?: ReactNode;
}) {
  const router = useRouter();
  // Mirror the `currentDate` prop into local state during render rather
  // than in an effect — React 19 lints `useEffect(() => setX(prop),
  // [prop])` because it triggers a cascading render. See React's
  // "you might not need an effect" docs.
  const [val, setVal] = useState(currentDate);
  const [snapshot, setSnapshot] = useState(currentDate);
  if (snapshot !== currentDate) {
    setSnapshot(currentDate);
    setVal(currentDate);
  }

  // Drill-up affordance on the left of the label row. Month → Year
  // uses the currently-viewed year; Day → Month lives in DayList (not
  // here — DayList uses its own inline label instead of this shared
  // component). Week/Year get no back link (Week's drill-up is
  // ambiguous, Year has no parent view).
  const parentLink = (() => {
    if (view === "month") {
      return {
        href: `/?view=year&date=${currentDate}`,
        label: `‹ ${currentDate.slice(0, 4)}`,
        title: `Go to year view of ${currentDate.slice(0, 4)}`,
      };
    }
    return null;
  })();

  return (
    <div className="relative flex flex-col gap-1">
      {parentLink && (
        <Link
          href={parentLink.href}
          className="absolute left-0 top-0 shrink-0 rounded-md border border-zinc-300 px-2 py-0.5 text-sm font-semibold leading-tight text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
          aria-label={parentLink.title}
        >
          {parentLink.label}
        </Link>
      )}
      {/* Friendly label above the controls — changes in length here can't
          shift the arrows below because they're on a different row. */}
      <p className="text-center text-sm font-medium text-zinc-700 dark:text-zinc-300">
        {label}
      </p>

      {/* Wrap on narrow screens so nothing (date input, Today, the
          Timeline/Filters chips) gets pushed off the right edge on a phone —
          the native date input is wide, so a no-wrap row overflowed and the
          controls "disappeared" in Week view. */}
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={hrefFor(view, prevDate)}
          aria-label="Previous"
          data-datenav="prev"
          className="tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          ←
        </Link>
        <input
          type="date"
          value={val}
          onChange={(e) => {
            setVal(e.target.value);
            if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
              router.push(hrefFor(view, e.target.value));
            }
          }}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <Link
          href={hrefFor(view, nextDate)}
          aria-label="Next"
          data-datenav="next"
          className="tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          →
        </Link>
        <Link
          href={`/?view=${view}`}
          className="tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
        >
          Today
        </Link>
        <IncompleteButton info={incompleteInfo} />
        {/* Chips slot — right-aligned via ml-auto so the date controls
            keep their left grouping and Timeline/Filters float to the
            end of the same row. */}
        {chipsSlot && <div className="ml-auto shrink-0">{chipsSlot}</div>}
      </div>
    </div>
  );
}

function hrefFor(view: ViewKind, date: string): string {
  return `/?view=${view}&date=${date}`;
}
