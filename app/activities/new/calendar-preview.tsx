"use client";

// ---------------------------------------------------------------------------
// Calendar preview shown below the create-activity form.
//
// As the user changes name + rhythm + dates, the form pipes the derived
// rhythm and the activity name here. We render a 5-week grid starting from
// the Monday of the start date's week. Each scheduled day fills with a
// dark cell + the activity name as a small banner — so you literally see
// what's about to land on your calendar.
//
// FUTURE (per user backlog): when multiple activities can be previewed at
// once, group banners by tag and collapse overflow as "+N more."
// ---------------------------------------------------------------------------

import { addDays, format, startOfWeek } from "date-fns";

import { generateInstances } from "@/lib/domain/rhythms";
import type { Reminder } from "@/lib/validators/reminder";
import type { Rhythm } from "@/lib/validators/rhythm";

const WINDOW_DAYS = 35; // 5 weeks
const WEEK_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TODAY_STR = new Date().toISOString().slice(0, 10);

export function CalendarPreview({
  rhythm,
  startDate,
  endDate,
  activityName,
  reminders = [],
  extraDates = [],
}: {
  rhythm: Rhythm | null;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD or null = open-ended
  activityName: string;
  reminders?: Reminder[];
  /**
   * Extra start dates from Unrhythmic Selection — each becomes a
   * scheduled cell on the preview alongside the primary startDate.
   * Dates that fall outside the 35-day preview window get counted
   * in a "+ N more" notice below.
   */
  extraDates?: string[];
}) {
  // Guard: a date input mid-edit can hand us "" or partial strings like
  // "2026-05-" — these used to bubble Invalid Date through addDays/format
  // and crash the whole page. If start date isn't a clean YYYY-MM-DD, just
  // render a placeholder.
  if (!isValidDateString(startDate)) {
    return (
      <Pane>
        <Header count={null} endDate={endDate} startedAlready={false} />
        <p className="text-xs text-zinc-500">
          Finish entering a start date to see the preview.
        </p>
      </Pane>
    );
  }

  if (!rhythm) {
    return (
      <Pane>
        <Header count={null} endDate={endDate} startedAlready={false} />
        <p className="text-xs text-zinc-500">
          Pick a rhythm and the preview will appear here.
        </p>
      </Pane>
    );
  }

  // Window: from startDate, 35 days forward (clamped by endDate if set).
  const from = startDate;
  // LOCAL midnight — avoids the addDays + format off-by-one we hit on the
  // dashboard arrows.
  const startD = parseLocalDate(startDate);
  const windowEndStr = format(addDays(startD, WINDOW_DAYS - 1), "yyyy-MM-dd");
  const effectiveTo =
    endDate && endDate < windowEndStr ? endDate : windowEndStr;

  let instances: ReturnType<typeof generateInstances> = [];
  // A "Once" with a later end date is a multi-day event: it materializes one
  // occurrence per day across its span (mirrors createActivity), so preview
  // it that way too instead of a single day.
  const isSpan =
    rhythm.type === "single" &&
    endDate !== null &&
    isValidDateString(endDate) &&
    endDate > startDate;
  try {
    instances = isSpan
      ? generateInstances({ type: "daily" }, { from, to: effectiveTo })
      : generateInstances(rhythm, { from, to: effectiveTo });
  } catch {
    instances = [];
  }
  const instanceDays = new Set(instances.map((i) => i.scheduledFor));
  // Fold Selection's extra dates in so they highlight on the grid the
  // same way the primary date does. Only dates within the visible
  // window land in `instanceDays`; the rest are counted in
  // `extraOutsideWindow` for the notice below the grid.
  let extraOutsideWindow = 0;
  for (const d of extraDates) {
    if (!isValidDateString(d) || d === startDate) continue;
    if (d >= startDate && d <= windowEndStr) {
      instanceDays.add(d);
    } else {
      extraOutsideWindow++;
    }
  }

  // Build the set of days that will trigger a reminder. For each scheduled
  // instance and each reminder, the reminder fires `r.days` days earlier.
  // Reminders with days = 0 (same-day offset) aren't marked separately —
  // they're implied by the instance day itself.
  // Mark every day on which a reminder fires for an instance — INCLUDING
  // same-day reminders (r.days === 0). For same-day reminders the marker
  // lands on the event day itself; the cell then shows both the event
  // banner AND the small reminder indicator.
  const reminderDays = new Set<string>();
  if (reminders.length > 0) {
    for (const inst of instances) {
      for (const r of reminders) {
        const day = format(
          addDays(parseLocalDate(inst.scheduledFor), -r.days),
          "yyyy-MM-dd"
        );
        reminderDays.add(day);
      }
    }
  }

  // Grid: start at Monday of the week containing startDate.
  const gridStart = startOfWeek(startD, { weekStartsOn: 1 });
  const cells = Array.from({ length: WINDOW_DAYS }, (_, i) => {
    const date = addDays(gridStart, i);
    const dateStr = format(date, "yyyy-MM-dd");
    return {
      date,
      dateStr,
      inRange:
        dateStr >= startDate && (endDate === null || dateStr <= endDate),
      hasInstance: instanceDays.has(dateStr),
      hasReminder: reminderDays.has(dateStr),
      isToday: dateStr === TODAY_STR,
      isStartDate: dateStr === startDate,
    };
  });

  const trimmedName = activityName.trim();

  return (
    <Pane>
      <Header
        count={instances.length}
        endDate={endDate}
        startedAlready={!endDate && startDate < TODAY_STR}
      />
      <div className="grid w-full min-w-0 grid-cols-7 gap-1">
        {WEEK_HEADERS.map((d) => (
          <div
            key={d}
            className="text-center text-[10px] font-medium uppercase tracking-wide text-zinc-500"
          >
            {d}
          </div>
        ))}
        {cells.map((c) => (
          <Cell key={c.dateStr} {...c} activityName={trimmedName} />
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500">
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-zinc-900 align-middle dark:bg-zinc-50" />
        Scheduled ·{" "}
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-zinc-900 align-middle dark:border-zinc-50" />
        Today
        {reminders.length > 0 && (
          <>
            {" · "}
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-300 align-middle dark:bg-amber-700" />
            Reminder
          </>
        )}
        {" · "}
        <span className="text-zinc-400">faded</span> = outside window
      </p>
      {extraOutsideWindow > 0 && (
        <p className="text-[11px] italic text-zinc-500">
          + {extraOutsideWindow} selected date
          {extraOutsideWindow === 1 ? "" : "s"} outside this 5-week
          window (still scheduled).
        </p>
      )}
    </Pane>
  );
}

// ---------------------------------------------------------------------------

function isValidDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseLocalDate(s);
  return !Number.isNaN(d.getTime());
}

function parseLocalDate(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function Pane({ children }: { children: React.ReactNode }) {
  return (
    <div
      // Marked so density CSS in globals.css can shrink the cells and
      // labels for Compact mode (or expand them for Expanded) without
      // needing to know about this component's Tailwind class list.
      data-form-section="calendar-preview"
      className="flex w-full min-w-0 flex-col gap-3 overflow-hidden rounded-md border border-zinc-200 p-3 dark:border-zinc-800 sm:p-4"
    >
      {children}
    </div>
  );
}

function Header({
  count,
  endDate,
  startedAlready,
}: {
  count: number | null;
  endDate: string | null;
  startedAlready: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h3 className="text-sm font-medium">Schedule preview</h3>
      <p className="text-xs text-zinc-500">
        {count === null
          ? "—"
          : `${count} occurrence${count === 1 ? "" : "s"} in the next 5 weeks`}
        {endDate && ` · ends ${endDate}`}
        {startedAlready && " · started already"}
      </p>
    </div>
  );
}

function Cell({
  date,
  inRange,
  hasInstance,
  hasReminder,
  isToday,
  isStartDate,
  activityName,
}: {
  date: Date;
  dateStr: string;
  inRange: boolean;
  hasInstance: boolean;
  hasReminder: boolean;
  isToday: boolean;
  isStartDate: boolean;
  activityName: string;
}) {
  let cls =
    "relative flex aspect-square min-w-0 flex-col items-start gap-0.5 overflow-hidden rounded p-1 text-[11px] leading-tight select-none";

  if (hasInstance) {
    cls += " bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900";
  } else if (inRange) {
    cls += " text-zinc-700 dark:text-zinc-300";
  } else {
    cls += " text-zinc-300 dark:text-zinc-700";
  }
  if (isToday && !hasInstance) cls += " ring-1 ring-zinc-900 dark:ring-zinc-50";
  if (isStartDate && !hasInstance && !isToday) cls += " underline underline-offset-2";

  return (
    <div
      className={cls}
      title={
        hasInstance
          ? `${activityName || "Activity"}${hasReminder ? " (reminder)" : ""} — ${date.toDateString()}`
          : hasReminder
            ? `Reminder fires this day — ${date.toDateString()}`
            : date.toDateString()
      }
    >
      <span className={hasInstance ? "font-semibold" : ""}>{date.getDate()}</span>
      {hasInstance && activityName && (
        <span className="line-clamp-2 w-full break-words text-[10px] font-medium opacity-90">
          {activityName}
        </span>
      )}
      {/* Small reminder strip at the bottom — doesn't block the day; coexists
          with the event banner above it. Single character keeps it visible
          even when the cell is tiny. */}
      {hasReminder && (
        <span
          aria-hidden
          className={`absolute inset-x-0 bottom-0 truncate px-1 text-[8px] font-medium leading-tight ${
            hasInstance
              ? "bg-amber-400/90 text-zinc-900 dark:bg-amber-500/90"
              : "bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-200"
          }`}
        >
          🔔
        </span>
      )}
    </div>
  );
}
