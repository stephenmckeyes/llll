"use client";

// ---------------------------------------------------------------------------
// ActivityFormFields — the body of every form that adds or edits an activity:
// the Add Activity page and pop-up, Edit rhythm, Unarchive, copying a friend's
// activity, group activities, invitations and coach plans.
//
// It owns all the field state. The parent renders the <form>, the buttons and
// any error; everything is submitted through the inputs' names.
//
// Everything is always there: no "+ More options", no rows that open (both tried,
// both taken out). The name is written like the title it becomes, where and notes
// are quiet lines under it, and when it happens is one block. Only the picture of
// the schedule waits behind a button at the bottom.
//
// Not asked, because it's the same for everything: a missed activity is pushed to
// tomorrow (missInstance), and you mark it done yourself.
// ---------------------------------------------------------------------------

import { format } from "date-fns";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { WorkoutPlan } from "@/lib/domain/entries";
import { endToShow, movedEnd } from "@/lib/domain/activity-form-data";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { TAGS_ON, type TagMap } from "@/lib/domain/tags";
import { normalizeReminder, type Reminder } from "@/lib/validators/reminder";
import {
  normalizeFrequencyPeriod,
  type DayOfWeek,
  type PeriodUnit,
  type Rhythm,
} from "@/lib/validators/rhythm";

import { CalendarPreview } from "./calendar-preview";
import { Check } from "./check";
import { EntryBuilder } from "./entry-builder";
import { RemindersField } from "./reminders-field";
import { TagPicker } from "./tag-picker";

export type RhythmKind =
  | "single"
  | "selection"
  | "daily"
  | "weekdays"
  | "interval"
  | "frequency";

const RHYTHMS: ReadonlyArray<{ kind: RhythmKind; label: string }> = [
  { kind: "single", label: "Once" },
  { kind: "selection", label: "Pick Dates" },
  { kind: "daily", label: "Daily" },
  { kind: "weekdays", label: "Set Days" },
  { kind: "interval", label: "Every N Days" },
  { kind: "frequency", label: "Flexible" },
];
const doesRepeat = (k: RhythmKind) => k !== "single" && k !== "selection";

const WEEKDAYS: ReadonlyArray<{ value: DayOfWeek; label: string }> = [
  { value: "mon", label: "Monday" },
  { value: "tue", label: "Tuesday" },
  { value: "wed", label: "Wednesday" },
  { value: "thu", label: "Thursday" },
  { value: "fri", label: "Friday" },
  { value: "sat", label: "Saturday" },
  { value: "sun", label: "Sunday" },
];

/** Text you write on a line rather than in a box. 16px, or an iPhone zooms in. */
const lineInput =
  "w-full min-w-0 border-0 bg-transparent p-0 text-base outline-none placeholder:text-zinc-500 dark:placeholder:text-zinc-400";
/** Something you can change inside a line. */
const chip =
  "min-h-10 rounded-lg border border-zinc-300 bg-white px-2.5 text-base dark:border-zinc-700 dark:bg-zinc-950";
/** A phone has no room for the clock picture; tapping the time opens the same thing. */
const timeChip = `${chip} max-sm:px-2 max-sm:[&::-webkit-calendar-picker-indicator]:hidden`;
const addButton =
  "min-h-10 touch-manipulation rounded-lg px-2.5 text-base font-medium text-zinc-700 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800";

/** Minimal shape this component needs from an activity. Compatible
 *  with both `DayInstance["activity"]` and the `ActivityRow` used in
 *  /activities — both expose every one of these fields. */
export type ActivityFormInitial = {
  name: string;
  notes: string | null;
  /** Where it happens, in the person's own words (migration 0128). */
  place?: string | null;
  rhythm: Rhythm;
  priority: number;
  scheduled_times: string[];
  /** Parallel array to scheduled_times (migration 0032). "" = no end
   *  time in that slot. Omitted / short array reads as trailing "". */
  scheduled_end_times?: string[];
  default_skill_tags: string[];
  start_date: string;
  end_date: string | null;
  reminders: Array<{ amount: number; unit: string }>;
  /** Show its streak (migration 0016); it's tracked either way. Left out for a new
   *  activity, which then shows one as soon as it repeats. */
  track_on_grid?: boolean;
  /** Migration 0026. When true, the activity archives itself as soon
   *  as its instance completes (or is finalised as missed for a
   *  single). Default true for new singles, false for recurring. */
  auto_archive: boolean;
  /** Migration 0092 — 'form' | 'workout' | null. The schema is loaded on
   *  demand by the EntryBuilder (needs the activity id). */
  entry_kind?: "form" | "workout" | null;
  /** New activities only: start on this workout (e.g. an adventure's hike). */
  entry_workout?: WorkoutPlan;
};

export function ActivityFormFields({
  initialValues,
  blankStartDate = false,
  tagMap,
  oneDay = false,
  todayStr,
  showPlace = true,
  showStreaks = true,
  showReminders = true,
  showSelection = false,
  showEntry = false,
  toPlan = false,
  activityId,
}: {
  initialValues: ActivityFormInitial;
  /** Start with an empty start date (unarchiving), so a fresh one gets picked. */
  blankStartDate?: boolean;
  tagMap: TagMap;
  /** Changing a repeating activity on one day: leaves out what belongs to the whole of it. */
  oneDay?: boolean;
  /** Given where there's a calendar to picture it on: offers the schedule preview, with this day marked as today. */
  todayStr?: string;
  /** Off where the place is asked for another way (invitations) or not kept (coach plans). */
  showPlace?: boolean;
  showStreaks?: boolean;
  showReminders?: boolean;
  /** Offer "Pick Dates", which makes one activity per date. Only when adding. */
  showSelection?: boolean;
  /** Offer a form or a workout to fill in (migration 0092). */
  showEntry?: boolean;
  /** A workout here can become a whole workout plan (their own new activity only). */
  toPlan?: boolean;
  /** The activity being edited, so its form or workout can be loaded. */
  activityId?: string;
}) {
  const init = initRhythmKindFromActivity(initialValues);
  const [name, setName] = useState(initialValues.name);
  const [notes, setNotes] = useState(initialValues.notes ?? "");
  const [place, setPlace] = useState(initialValues.place ?? "");
  const [rhythmKind, setRhythmKind] = useState<RhythmKind>(init.kind);
  const [weekdays, setWeekdays] = useState<DayOfWeek[]>(init.weekdays);
  // Text, so a number can be cleared and retyped.
  const [intervalDaysStr, setIntervalDaysStr] = useState(init.intervalDaysStr);
  const [frequencyCountStr, setFrequencyCountStr] = useState(init.frequencyCountStr);
  const [frequencyPerCountStr, setFrequencyPerCountStr] = useState(init.frequencyPerCountStr);
  const [frequencyPerUnit, setFrequencyPerUnit] = useState<PeriodUnit>(init.frequencyPerUnit);
  const [scheduledTimes, setScheduledTimes] = useState<string[]>(init.scheduledTimes);
  // One per start time; "" means no end.
  const [scheduledEndTimes, setScheduledEndTimes] = useState<string[]>(
    init.scheduledTimes.map((_, i) => init.scheduledEndTimes[i] ?? "")
  );
  const [reminders, setReminders] = useState<Reminder[]>(
    initialValues.reminders.map(normalizeReminder)
  );
  const repeats = doesRepeat(rhythmKind);
  const [streak, setStreak] = useState(doesRepeat(init.kind) ? (initialValues.track_on_grid ?? true) : true);
  const [startDate, setStartDate] = useState(blankStartDate ? "" : initialValues.start_date);
  const [endDate, setEndDate] = useState(endToShow(initialValues.rhythm, initialValues.start_date, initialValues.end_date));
  // "Pick Dates": the dates after the first.
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [previewing, setPreviewing] = useState(false);
  // Goes up each time the last day moved by itself, so it lights up again.
  const [endMoved, setEndMoved] = useState(0);
  const picture = useRef<HTMLDivElement>(null);

  /** An event over several days keeps its length when it moves. A rhythm's last day stays put. */
  function moveStart(to: string) {
    setStartDate(to);
    if (rhythmKind !== "single") return;
    const end = movedEnd(startDate, endDate, to);
    if (end && end !== endDate) setEndMoved((n) => n + 1);
    setEndDate(end);
  }
  function toggleWeekday(day: DayOfWeek) {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }
  const setAt = (i: number, value: string) => (prev: string[]) =>
    prev.map((t, idx) => (idx === i ? value : t));
  const dropAt = (i: number) => (prev: string[]) => prev.filter((_, idx) => idx !== i);
  function addScheduledTime() {
    setScheduledTimes((prev) => [...prev, "12:00"]);
    setScheduledEndTimes((prev) => [...prev, ""]);
  }
  function removeScheduledTime(i: number) {
    setScheduledTimes(dropAt(i));
    setScheduledEndTimes(dropAt(i));
  }

  const intervalDays = Math.max(1, parseInt(intervalDaysStr, 10) || 1);
  const isSelection = rhythmKind === "selection";
  // A "Once" that ends after it starts is an event over several days.
  const isMultiDay =
    rhythmKind === "single" && endDate !== "" && startDate !== "" && endDate > startDate;
  const withStreak = showStreaks && !oneDay && repeats;
  const rhythm = previewRhythm();

  function togglePreview() {
    flushSync(() => setPreviewing(!previewing));
    if (!previewing) picture.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="rhythmType" value={rhythmKind} />
      <input type="hidden" name="priority" value={initialValues.priority} />
      <input type="hidden" name="trackOnGrid" value={String(withStreak && streak)} />
      <input type="hidden" name="autoArchive" value={String(initialValues.auto_archive)} />

      <div>
        <input
          type="text"
          name="name"
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Activity name"
          placeholder="Activity name"
          className="w-full min-w-0 border-0 border-b-2 border-zinc-300 bg-transparent px-0 pb-2 pt-1 font-display text-2xl font-semibold tracking-tight outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-900 dark:border-zinc-700 dark:placeholder:text-zinc-500 dark:focus:border-zinc-50"
        />
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {showPlace && (
            <Line icon="where">
              <input
                type="text"
                name="place"
                maxLength={120}
                aria-label="Where"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="Where"
                className={`${lineInput} min-h-12`}
              />
            </Line>
          )}
          <Line icon="notes" top>
            {/* As tall as what's written in it. */}
            <textarea
              name="notes"
              rows={Math.min(8, notes.split("\n").length)}
              maxLength={2000}
              aria-label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes"
              className={`${lineInput} block max-h-56 resize-none py-3 leading-6 [field-sizing:content]`}
            />
          </Line>
        </div>
      </div>

      {/* Tags are off (TAGS_ON), but an activity that has some keeps them. */}
      <div hidden={!TAGS_ON}>
        <TagPicker initialSelected={initialValues.default_skill_tags} initialTagMap={tagMap} compact />
      </div>

      <div className="divide-y divide-zinc-200 rounded-2xl bg-zinc-100 px-4 dark:divide-zinc-800 dark:bg-zinc-900">
        {!oneDay && (
          <div>
            <Line icon="repeat">
              <span className="relative flex w-full items-center">
                <select
                  aria-label="How often"
                  value={rhythmKind}
                  onChange={(e) => setRhythmKind(e.target.value as RhythmKind)}
                  className="min-h-12 w-full cursor-pointer appearance-none border-0 bg-transparent p-0 pr-8 text-base font-semibold outline-none [&>option]:bg-white dark:[&>option]:bg-zinc-900"
                >
                  {RHYTHMS.filter((r) => r.kind !== "selection" || showSelection).map(({ kind, label }) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                </select>
                <Icon name="down" className="pointer-events-none absolute right-0" />
              </span>
            </Line>

            {rhythmKind === "weekdays" && (
              <div className="grid grid-cols-7 gap-1 pb-3">
                {weekdays.map((day) => (
                  <input key={day} type="hidden" name="weekday" value={day} />
                ))}
                {WEEKDAYS.map((d) => {
                  const on = weekdays.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      aria-label={d.label}
                      aria-pressed={on}
                      onClick={() => toggleWeekday(d.value)}
                      className={`mx-auto flex h-10 w-10 touch-manipulation items-center justify-center rounded-full text-base font-semibold transition-colors ${
                        on
                          ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                          : "bg-white text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {d.label[0]}
                    </button>
                  );
                })}
              </div>
            )}

            {rhythmKind === "interval" && (
              <div className="flex flex-wrap items-center gap-2 pb-3 pl-8">
                <span>Every</span>
                <Stepper name="intervalDays" label="Days" max={365} value={intervalDaysStr} set={setIntervalDaysStr} />
                <span>{intervalDays === 1 ? "day" : "days"}</span>
              </div>
            )}

            {rhythmKind === "frequency" && (
              <div className="flex flex-wrap items-center gap-2 pb-3 pl-8">
                <Stepper name="frequencyCount" label="Times" max={99} value={frequencyCountStr} set={setFrequencyCountStr} />
                <span>times every</span>
                <input
                  type="number"
                  name="frequencyPerCount"
                  aria-label="Every how many"
                  min={1}
                  max={99}
                  value={frequencyPerCountStr}
                  onChange={(e) => setFrequencyPerCountStr(e.target.value)}
                  className={`${chip} w-14 text-center`}
                />
                <select
                  name="frequencyPerUnit"
                  aria-label="Days, weeks or months"
                  value={frequencyPerUnit}
                  onChange={(e) => setFrequencyPerUnit(e.target.value as PeriodUnit)}
                  className={chip}
                >
                  {(["days", "weeks", "months"] as const).map((u) => (
                    <option key={u} value={u}>
                      {frequencyPerCountStr === "1" ? u.slice(0, -1) : u}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <Line icon="date" top={isSelection}>
          <div className="flex min-h-12 w-full flex-wrap items-center gap-x-2 gap-y-1.5 py-1">
            <DatePick name="startDate" title="Start date" required value={startDate} empty="Pick a day" onChange={moveStart} />
            {isSelection ? (
              <>
                {/* Each one sends its own startDate, and becomes its own one-time activity. */}
                {extraDates.map((d, i) => (
                  <DatePick
                    key={i}
                    name="startDate"
                    title={`Date ${i + 2}`}
                    value={d}
                    empty="Pick a day"
                    onChange={(v) => setExtraDates(setAt(i, v))}
                    onClear={() => setExtraDates(dropAt(i))}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setExtraDates((prev) => [...prev, nextDay(prev.at(-1) || startDate || initialValues.start_date)])}
                  className={addButton}
                >
                  + Add date
                </button>
              </>
            ) : (
              !oneDay && (
                <>
                  <span className="text-zinc-500">to</span>
                  <DatePick
                    key={endMoved}
                    glow={endMoved > 0}
                    name="endDate"
                    title="End date"
                    value={endDate}
                    min={startDate}
                    empty={repeats ? "No end" : "Same day"}
                    onChange={setEndDate}
                    onClear={endDate ? () => setEndDate("") : undefined}
                  />
                </>
              )
            )}
          </div>
        </Line>

        <Line icon="time" top={scheduledTimes.length > 1}>
          <div className="flex min-h-12 w-full flex-wrap items-center gap-1.5 py-1">
            {scheduledTimes.map((t, i) => (
              <span key={i} className="flex items-center gap-1">
                <input
                  type="time"
                  name="scheduledTime"
                  aria-label="Starts at"
                  value={t}
                  onChange={(e) => setScheduledTimes(setAt(i, e.target.value))}
                  className={timeChip}
                />
                <span className="text-zinc-500">to</span>
                {/* A hidden copy keeps both lists the same length when there's no end. */}
                <input type="hidden" name="scheduledEndTime" value={scheduledEndTimes[i] ?? ""} />
                <input
                  type="time"
                  aria-label="Ends at (optional)"
                  value={scheduledEndTimes[i] ?? ""}
                  onChange={(e) => setScheduledEndTimes(setAt(i, e.target.value))}
                  className={timeChip}
                />
                <button
                  type="button"
                  onClick={() => removeScheduledTime(i)}
                  aria-label="Remove time"
                  className="min-h-10 min-w-8 touch-manipulation rounded-lg text-lg text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                >
                  ×
                </button>
              </span>
            ))}
            <button type="button" onClick={addScheduledTime} className={`${addButton} -ml-2.5`}>
              + Add time
            </button>
          </div>
        </Line>

        {showReminders && (
          <Line icon="bell">
            <div className="flex min-h-12 w-full items-center py-1">
              <RemindersField reminders={reminders} setReminders={setReminders} compact />
            </div>
          </Line>
        )}
      </div>

      {(withStreak || showEntry) && (
        <EntryBuilder
          activityId={activityId}
          initialWorkout={initialValues.entry_workout}
          offer={showEntry}
          toPlan={toPlan}
          before={
            withStreak && (
              <Check on={streak} set={setStreak}>
                Show streak
              </Check>
            )
          }
        />
      )}

      {todayStr !== undefined && !oneDay && (
        <div ref={picture} className="scroll-mb-4">
          <button
            type="button"
            aria-expanded={previewing}
            onClick={togglePreview}
            className={`flex min-h-14 w-full touch-manipulation items-center gap-3 bg-zinc-200 px-4 py-2 text-left hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 ${
              previewing ? "rounded-t-2xl" : "rounded-2xl"
            }`}
          >
            <Icon name="date" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Schedule preview</span>
              <span suppressHydrationWarning className="block truncate text-sm text-zinc-700 dark:text-zinc-300">
                {inWords()}
              </span>
            </span>
            <Icon name="down" className={`transition-transform ${previewing ? "rotate-180" : ""}`} />
          </button>
          {previewing && (
            <div className="rounded-b-2xl bg-zinc-100 dark:bg-zinc-900">
              <CalendarPreview
                todayStr={todayStr}
                rhythm={rhythm}
                startDate={startDate}
                endDate={isSelection || (rhythmKind === "single" && !isMultiDay) ? startDate : endDate || null}
                activityName={name}
                reminders={reminders}
                extraDates={isSelection ? extraDates : undefined}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  /** "Mon, Wed, Fri from Jan 4": what the picture will show. */
  function inWords(): string {
    if (!startDate) return "Pick a day first";
    if (!rhythm) return "Pick at least one day of the week";
    const days = isSelection ? 1 + extraDates.length : 1;
    if (days > 1) return `${days} dates from ${dayName(startDate)}`;
    if (isMultiDay) return `${dayName(startDate)} to ${dayName(endDate)}`;
    if (!repeats) return `Once, ${dayName(startDate)}`;
    return `${summarizeRhythm(rhythm, scheduledTimes)} from ${dayName(startDate)}${endDate ? ` to ${dayName(endDate)}` : ""}`;
  }

  /** What the form describes so far, or null while it's incomplete. */
  function previewRhythm(): Rhythm | null {
    const count = Math.max(1, parseInt(frequencyCountStr, 10) || 1);
    const times = scheduledTimes.filter((t) => /^\d{2}:\d{2}$/.test(t)).length;
    switch (rhythmKind) {
      case "daily":
        // Several times a day is saved as so many times per day.
        return times > 1
          ? { type: "frequency", count: times, perCount: 1, perUnit: "days" }
          : { type: "daily" };
      case "weekdays":
        return weekdays.length === 0 ? null : { type: "weekdays", days: weekdays };
      case "interval":
        return { type: "interval", days: intervalDays };
      case "frequency":
        return {
          type: "frequency",
          count,
          perCount: Math.max(1, parseInt(frequencyPerCountStr, 10) || 1),
          perUnit: frequencyPerUnit,
        };
      default:
        return isMultiDay ? { type: "daily" } : { type: "single" };
    }
  }
}

const ICONS = {
  where: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  notes: <path d="M5 7h14M5 12h14M5 17h9" />,
  repeat: <path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1" />,
  date: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  time: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  bell: <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5M4.5 16.5h15M10 19.5a2.2 2.2 0 0 0 4 0" />,
  down: <path d="M6.5 9.5 12 15l5.5-5.5" />,
};

function Icon({ name, className = "" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`h-5 w-5 shrink-0 text-zinc-600 dark:text-zinc-400 ${className}`}
    >
      {ICONS[name]}
    </svg>
  );
}

/** One line of the form: a picture saying what it's about, and the field. */
function Line({ icon, top = false, children }: { icon: keyof typeof ICONS; top?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex gap-3 ${top ? "items-start" : "items-center"}`}>
      <Icon name={icon} className={top ? "mt-3.5" : ""} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A day that reads as words and opens the phone's own picker when tapped. */
function DatePick({
  name,
  title,
  value,
  empty,
  min,
  required,
  glow = false,
  onChange,
  onClear,
}: {
  name: string;
  title: string;
  value: string;
  /** Lights up once: it changed by itself. */
  glow?: boolean;
  /** What to say while there's no date. */
  empty: string;
  min?: string;
  required?: boolean;
  onChange: (v: string) => void;
  onClear?: () => void;
}) {
  return (
    <span className="inline-flex items-center">
      <span
        className={`relative inline-flex items-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900 dark:has-[:focus-visible]:ring-zinc-50 ${chip} ${glow ? "just-added" : ""} ${value ? "" : "border-dashed text-zinc-600 dark:text-zinc-400"}`}
      >
        <span aria-hidden suppressHydrationWarning className="whitespace-nowrap">
          {value ? dayName(value) : empty}
        </span>
        <input
          type="date"
          name={name}
          aria-label={title}
          required={required}
          min={min || undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => {
            // Phones open it by themselves; with a mouse only its hidden icon would.
            if (!window.matchMedia("(pointer: fine)").matches) return;
            try {
              e.currentTarget.showPicker();
            } catch {
              // An old browser: typing still works.
            }
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </span>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={`Clear ${title.toLowerCase()}`}
          className="min-h-10 min-w-8 touch-manipulation rounded-lg text-lg text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
        >
          ×
        </button>
      )}
    </span>
  );
}

function Stepper({
  name,
  label,
  max,
  value,
  set,
}: {
  name: string;
  label: string;
  max: number;
  value: string;
  set: (v: string) => void;
}) {
  const n = Math.min(max, Math.max(1, parseInt(value, 10) || 1));
  const button =
    "h-10 w-10 touch-manipulation text-xl leading-none hover:bg-zinc-200 disabled:opacity-40 dark:hover:bg-zinc-800";
  return (
    <span className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-950">
      <button type="button" aria-label={`${label}: one less`} disabled={n <= 1} onClick={() => set(String(n - 1))} className={button}>
        −
      </button>
      <input
        type="number"
        name={name}
        aria-label={label}
        min={1}
        max={max}
        value={value}
        onChange={(e) => set(e.target.value)}
        onBlur={() => set(String(n))}
        className="w-10 border-0 bg-transparent p-0 text-center text-base font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" aria-label={`${label}: one more`} disabled={n >= max} onClick={() => set(String(n + 1))} className={button}>
        +
      </button>
    </span>
  );
}

/** "Mon, Jan 4", with the year when it isn't this one. */
function dayName(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return format(new Date(y, m - 1, d), y === new Date().getFullYear() ? "EEE, MMM d" : "EEE, MMM d, yyyy");
}

function nextDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return y && m && d ? format(new Date(y, m - 1, d + 1), "yyyy-MM-dd") : ymd;
}

/**
 * Reverse-derive the rhythm-picker form state from an existing activity's
 * rhythm + scheduled_times. Used when initializing the form fields.
 */
function initRhythmKindFromActivity(a: ActivityFormInitial): {
  kind: RhythmKind;
  weekdays: DayOfWeek[];
  intervalDaysStr: string;
  frequencyCountStr: string;
  frequencyPerCountStr: string;
  frequencyPerUnit: PeriodUnit;
  scheduledTimes: string[];
  scheduledEndTimes: string[];
} {
  const r = a.rhythm;
  // The unified "Times of day" list. Optional — an activity may have no
  // set time at all (it then sorts to the end of the day). We surface the
  // activity's saved times verbatim (empty stays empty).
  const scheduledTimes = a.scheduled_times;
  const scheduledEndTimes = a.scheduled_end_times ?? [];
  const defaults = {
    kind: "single" as RhythmKind,
    weekdays: [] as DayOfWeek[],
    intervalDaysStr: "2",
    frequencyCountStr: "3",
    frequencyPerCountStr: "1",
    frequencyPerUnit: "weeks" as PeriodUnit,
    scheduledTimes,
    scheduledEndTimes,
  };

  if (r.type === "single") return { ...defaults, kind: "single" };
  if (r.type === "daily") return { ...defaults, kind: "daily" };
  if (r.type === "weekdays")
    return { ...defaults, kind: "weekdays", weekdays: r.days as DayOfWeek[] };
  if (r.type === "interval")
    return {
      ...defaults,
      kind: "interval",
      intervalDaysStr: String(r.days),
    };
  if (r.type === "frequency") {
    const { perCount, perUnit } = normalizeFrequencyPeriod(r);
    // Legacy "Multi-Daily" was a frequency rhythm with perUnit=days,
    // perCount=1, count > 1. The unified picker doesn't have a
    // separate multi_daily option anymore — Daily + multiple
    // scheduled_times produces the same shape on the server side.
    // So treat the legacy shape as `kind: "daily"` with the current
    // scheduled_times prefilled.
    if (perUnit === "days" && perCount === 1) {
      return { ...defaults, kind: "daily" };
    }
    return {
      ...defaults,
      kind: "frequency",
      frequencyCountStr: String(r.count),
      frequencyPerCountStr: String(perCount),
      frequencyPerUnit: perUnit,
    };
  }
  return defaults;
}
