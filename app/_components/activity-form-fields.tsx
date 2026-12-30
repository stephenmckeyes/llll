"use client";

// ---------------------------------------------------------------------------
// ActivityFormFields — the body of every form that adds or edits an activity:
// the Add Activity page and pop-up, Edit rhythm, Unarchive, copying a friend's
// activity, group activities, invitations and coach plans.
//
// It owns all the field state. The parent renders the <form>, the buttons and
// any error; everything is submitted through the inputs' names.
//
// It starts short, with the rest behind "More options" (lib/domain/form-parts.ts).
// Those open below the button, so nothing already on the screen moves, and the same
// spot closes them again. They stay mounted, so they still submit what they hold.
// ---------------------------------------------------------------------------

import { useState } from "react";

import {
  COMPLETION_MODE_LABEL,
  COMPLETION_MODES,
  coerceCompletionMode,
  type CompletionMode,
} from "@/lib/domain/completion-mode";
import type { EntryKind, WorkoutPlan } from "@/lib/domain/entries";
import { FORM_PART_LABEL, partsInUse, SHOWN_PARTS, type FormPart } from "@/lib/domain/form-parts";
import { TAGS_ON, type TagMap } from "@/lib/domain/tags";
import { normalizeReminder, type Reminder } from "@/lib/validators/reminder";
import {
  normalizeFrequencyPeriod,
  type DayOfWeek,
  type PeriodUnit,
  type Rhythm,
} from "@/lib/validators/rhythm";

import { CalendarPreview } from "./calendar-preview";
import { EntryBuilder } from "./entry-builder";
import { useFormParts } from "./form-parts-context";
import { Chevron, OpenRow, OptionRows, Reveal, SwitchRow } from "./option-rows";
import { RemindersField } from "./reminders-field";
import { RolloverButtonGroup } from "./rollover-button-group";
import { TagPicker } from "./tag-picker";

export type RhythmKind =
  | "single"
  | "selection"
  | "daily"
  | "weekdays"
  | "interval"
  | "frequency";

const COMPLETES: Record<CompletionMode, string> = {
  mark: "By you",
  auto: "By itself",
  both: "By you, or by itself",
};
const ENTRY: Record<EntryKind, string> = { form: "Form", workout: "Workout" };

const RHYTHMS: ReadonlyArray<{ kind: RhythmKind; label: string; more?: boolean }> = [
  { kind: "single", label: "Once" },
  { kind: "selection", label: "Pick Dates", more: true },
  { kind: "daily", label: "Daily" },
  { kind: "weekdays", label: "Days per Week" },
  { kind: "interval", label: "Every N Days", more: true },
  { kind: "frequency", label: "Target Count", more: true },
];

const WEEKDAYS: ReadonlyArray<{ value: DayOfWeek; label: string }> = [
  { value: "mon", label: "Mon" },
  { value: "tue", label: "Tue" },
  { value: "wed", label: "Wed" },
  { value: "thu", label: "Thu" },
  { value: "fri", label: "Fri" },
  { value: "sat", label: "Sat" },
  { value: "sun", label: "Sun" },
];

/** The options that show as rows; notes and place are plain fields when they're always in view. */
const ROWS: readonly FormPart[] = ["priority", "streaks", "pinned", "missed", "completion", "entry", "preview"];

const inputClasses =
  "w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-zinc-900 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50 dark:disabled:bg-zinc-950";
// A bordered box around a borderless date input, with "(Start)" / "(End)" inside it.
const dateBoxClasses =
  "flex w-full min-w-0 items-center gap-1 rounded-md border border-zinc-300 bg-white px-3 py-2 shadow-sm focus-within:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-zinc-50";
const dateInnerClasses =
  "min-w-0 flex-1 border-0 bg-transparent p-0! text-sm outline-none disabled:cursor-not-allowed";
const timeClasses =
  "rounded-md border border-zinc-300 bg-white px-1.5 py-0.5 text-xs dark:border-zinc-700 dark:bg-zinc-900";
const smallButton =
  "rounded-md border border-zinc-300 px-2 py-0.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900";

function choice(on: boolean): string {
  return on
    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900";
}

/** Minimal shape this component needs from an activity. Compatible
 *  with both `DayInstance["activity"]` and the `ActivityRow` used in
 *  /activities — both expose every one of these fields. */
export type ActivityFormInitial = {
  name: string;
  notes: string | null;
  /** Where it happens, in the person's own words (migration 0128). */
  place?: string | null;
  /** The one activity kept at the top of every day (migration 0128). */
  is_priority?: boolean;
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
  /** Show this activity in the Grid view (migration 0016). Everything is
   *  still tracked; this only gates grid display. */
  track_on_grid: boolean;
  /** Migration 0021 — how a MISSED recurring occurrence should behave.
   *  Both default false (legacy: just mark missed). Hidden on single. */
  rollover_missed_days: boolean;
  rollover_change_rhythm: boolean;
  /** Migration 0026. When true, the activity archives itself as soon
   *  as its instance completes (or is finalised as missed for a
   *  single). Default true for new singles, false for recurring. */
  auto_archive: boolean;
  /** Migration 0035 — user-pinned "may want to re-initiate" flag.
   *  Independent of auto_archive. Defaults false. */
  pinned?: boolean;
  /** Migration 0059 — "auto-drop when past". Legacy; superseded by
   *  completion_mode. Kept so old callers still typecheck. */
  auto_resolve?: boolean;
  /** Migration 0065 — completion mode: 'mark' (must mark), 'auto' (comment-
   *  only, auto-completes when past), 'both'. Defaults 'mark'. */
  completion_mode?: CompletionMode;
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
  full = false,
  oneDay = false,
  todayStr,
  moreActions,
  showStreaks = true,
  showPinned = true,
  showReminders = true,
  showRollover = true,
  showCompletionType = false,
  initialCompletionType = "collective",
  showSelection = false,
  showCompletionMode = true,
  showAutoResolve = false,
  showEntry = false,
  activityId,
}: {
  initialValues: ActivityFormInitial;
  /** Start with an empty start date (unarchiving), so a fresh one gets picked. */
  blankStartDate?: boolean;
  tagMap: TagMap;
  /** Group, invitation and coach forms: no "More options", everything the flags allow shows. */
  full?: boolean;
  /** Changing a repeating activity on one day: leaves out what belongs to the whole of it. */
  oneDay?: boolean;
  /** Offers the schedule preview, with this day marked as today. */
  todayStr?: string;
  /** Sits at the end of the extra options. */
  moreActions?: React.ReactNode;
  showStreaks?: boolean;
  showPinned?: boolean;
  showReminders?: boolean;
  showRollover?: boolean;
  /** Group activities: one shared mark, or one per member (migration 0061). */
  showCompletionType?: boolean;
  initialCompletionType?: "collective" | "aggregate";
  /** Offer "Pick Dates", which makes one activity per date. Only when adding. */
  showSelection?: boolean;
  showCompletionMode?: boolean;
  /** Group activities: stays until marked, or completes itself (migration 0060). */
  showAutoResolve?: boolean;
  /** Offer a form or a workout to fill in (migration 0092). */
  showEntry?: boolean;
  /** The activity being edited, so its form or workout can be loaded. */
  activityId?: string;
}) {
  const init = initRhythmKindFromActivity(initialValues);
  const [name, setName] = useState(initialValues.name);
  const [notes, setNotes] = useState(initialValues.notes ?? "");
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
  const [trackOnGrid, setTrackOnGrid] = useState(initialValues.track_on_grid);
  const [rolloverMissedDays, setRolloverMissedDays] = useState(initialValues.rollover_missed_days);
  const [rolloverChangeRhythm, setRolloverChangeRhythm] = useState(
    initialValues.rollover_change_rhythm
  );
  // Falls back to the old auto_resolve flag for rows saved before 0065.
  const [completionMode, setCompletionMode] = useState<CompletionMode>(
    initialValues.completion_mode
      ? coerceCompletionMode(initialValues.completion_mode)
      : initialValues.auto_resolve
        ? "auto"
        : "mark"
  );
  const [modeTouched, setModeTouched] = useState(false);
  const [startDate, setStartDate] = useState(blankStartDate ? "" : initialValues.start_date);
  const [endDate, setEndDate] = useState(initialValues.end_date ?? "");
  const [completionType, setCompletionType] = useState<"collective" | "aggregate">(
    initialCompletionType
  );
  // "Pick Dates": the dates after the first.
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [pinned, setPinned] = useState(initialValues.pinned ?? false);
  const [isPriority, setIsPriority] = useState(initialValues.is_priority ?? false);
  const [place, setPlace] = useState(initialValues.place ?? "");
  const [entryKind, setEntryKind] = useState<EntryKind | null>(
    initialValues.entry_kind ?? (initialValues.entry_workout ? "workout" : null)
  );

  const [more, setMore] = useState(false);
  const [inUse] = useState(() => partsInUse(initialValues));
  const chosen = useFormParts();
  const offered: Record<FormPart, boolean> = {
    notes: true,
    place: !full,
    tags: true,
    rhythms: !oneDay,
    priority: !full && !oneDay,
    streaks: showStreaks && !oneDay,
    pinned: showPinned && !oneDay,
    missed: showRollover,
    completion: showCompletionMode,
    entry: showEntry,
    preview: todayStr !== undefined && !oneDay,
  };
  /** Always in view, rather than behind "More options". */
  const up = (p: FormPart) => offered[p] && (full || chosen.includes(p) || inUse.includes(p));
  const upRows = ROWS.filter(up);
  const moreRows = SHOWN_PARTS.filter((p) => offered[p] && !up(p));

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
  // A "Once" that ends after it starts is a multi-day event, which completes itself
  // unless someone says otherwise.
  const isMultiDay =
    rhythmKind === "single" && endDate !== "" && startDate !== "" && endDate > startDate;
  const effectiveMode: CompletionMode = !modeTouched && isMultiDay ? "auto" : completionMode;

  function addExtraDate() {
    setExtraDates((prev) => [...prev, startDate || initialValues.start_date]);
  }
  const updateExtraDate = (i: number, v: string) => setExtraDates(setAt(i, v));
  const removeExtraDate = (i: number) => setExtraDates(dropAt(i));

  const rhythms = RHYTHMS.filter(
    (r) =>
      (r.kind !== "selection" || showSelection) &&
      (!r.more || up("rhythms"))
  );
  const otherRhythm = RHYTHMS.find((r) => r.more && r.kind === rhythmKind)?.label;

  /** What an extra option is set to, or null while it's at its usual. */
  function setTo(p: FormPart): string | null {
    switch (p) {
      case "notes":
        return notes.trim() ? notes.trim().split("\n")[0] : null;
      case "place":
        return place.trim() || null;
      case "rhythms":
        return otherRhythm ?? null;
      case "priority":
        return isPriority ? "My one priority" : null;
      case "streaks":
        return trackOnGrid ? "On Streaks" : null;
      case "pinned":
        return pinned ? "Pinned" : null;
      case "missed":
        return !rolloverMissedDays
          ? "Dropped if missed"
          : rolloverChangeRhythm && rhythmKind !== "single"
            ? "Moves the days after too"
            : null;
      case "completion":
        return effectiveMode === "mark" ? null : COMPLETES[effectiveMode];
      case "entry":
        return entryKind ? ENTRY[entryKind] : null;
      default:
        return null;
    }
  }
  const setCount = moreRows.map(setTo).filter((v): v is string => v !== null);

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="rhythmType" value={rhythmKind} />
      <input type="hidden" name="priority" value={initialValues.priority} />
      <input type="hidden" name="trackOnGrid" value={String(trackOnGrid)} />
      <input type="hidden" name="rolloverMissedDays" value={String(rolloverMissedDays)} />
      <input type="hidden" name="rolloverChangeRhythm" value={String(rolloverChangeRhythm)} />
      <input type="hidden" name="autoArchive" value={String(initialValues.auto_archive)} />
      <input type="hidden" name="pinned" value={String(pinned)} />
      {offered.priority && <input type="hidden" name="isPriority" value={String(isPriority)} />}
      {offered.place && <input type="hidden" name="place" value={place} />}
      {/* Submitted from here, since the field itself can be in either of two spots. */}
      <input type="hidden" name="notes" value={notes} />
      <input type="hidden" name="completionMode" value={effectiveMode} />
      {/* Group and plan activities still read this older field. */}
      <input type="hidden" name="autoResolve" value={String(effectiveMode === "auto")} />

      <input
        type="text"
        name="name"
        required
        maxLength={120}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Activity name"
        className={inputClasses}
      />

      {up("notes") && notesField()}
      {up("place") && placeField()}

      <div hidden={!TAGS_ON}>
        <TagPicker
          initialSelected={initialValues.default_skill_tags}
          initialTagMap={tagMap}
          compact
        />
      </div>

      {/* --- Rhythm --- */}
      {!oneDay && <div className={`grid gap-1 ${rhythms.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {rhythms.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            onClick={() => setRhythmKind(kind)}
            aria-pressed={rhythmKind === kind}
            className={`touch-manipulation rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${choice(rhythmKind === kind)}`}
          >
            {label}
          </button>
        ))}
      </div>}

      {rhythmKind === "weekdays" && (
        <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Pick at least one.</p>
          {weekdays.map((day) => (
            <input key={day} type="hidden" name="weekday" value={day} />
          ))}
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d) => {
              const sel = weekdays.includes(d.value);
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => toggleWeekday(d.value)}
                  className={`touch-manipulation rounded-md border px-3 py-1.5 text-sm font-medium ${
                    sel
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {up("rhythms") && rhythmBoxes()}

      {/* --- Dates --- */}
      <div className={oneDay ? "grid" : "grid grid-cols-2 gap-2"}>
        <div className={dateBoxClasses}>
          <input
            type="date"
            name="startDate"
            required
            aria-label="Start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={dateInnerClasses}
          />
          {!oneDay && (
            <span className="shrink-0 pl-1 text-xs text-zinc-500 dark:text-zinc-400">(Start)</span>
          )}
        </div>
        {!oneDay && <div className={`${dateBoxClasses} ${isSelection ? "opacity-60" : ""}`}>
          <input
            type="date"
            name="endDate"
            aria-label="End date"
            value={isSelection ? "" : endDate}
            onChange={(e) => setEndDate(e.target.value)}
            disabled={isSelection}
            className={dateInnerClasses}
          />
          <span className="shrink-0 pl-1 text-xs text-zinc-500 dark:text-zinc-400">(End)</span>
          {!isSelection && endDate && (
            <button
              type="button"
              onClick={() => setEndDate("")}
              aria-label="Clear end date"
              title="No end date"
              className="ml-0.5 shrink-0 rounded p-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              ×
            </button>
          )}
        </div>}
      </div>

      {/* --- Times, with the reminders on the same line --- */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {scheduledTimes.map((t, i) => (
            <span key={i} className="flex items-center gap-1">
              <input
                type="time"
                name="scheduledTime"
                aria-label="Starts at"
                value={t}
                onChange={(e) => setScheduledTimes(setAt(i, e.target.value))}
                className={timeClasses}
              />
              <span aria-hidden className="text-xs text-zinc-400">
                –
              </span>
              {/* A hidden copy keeps both lists the same length when there's no end. */}
              <input type="hidden" name="scheduledEndTime" value={scheduledEndTimes[i] ?? ""} />
              <input
                type="time"
                aria-label="Ends at (optional)"
                value={scheduledEndTimes[i] ?? ""}
                onChange={(e) => setScheduledEndTimes(setAt(i, e.target.value))}
                title="End (optional)"
                className={timeClasses}
              />
              <button
                type="button"
                onClick={() => removeScheduledTime(i)}
                aria-label="Remove time"
                className={`min-w-9 ${smallButton}`}
              >
                ×
              </button>
            </span>
          ))}
          <button type="button" onClick={addScheduledTime} className={smallButton}>
            + Add time
          </button>
        </div>
        {showReminders && (
          <>
            <span aria-hidden className="h-4 w-px shrink-0 bg-zinc-300 dark:bg-zinc-700" />
            <RemindersField reminders={reminders} setReminders={setReminders} compact />
          </>
        )}
      </div>

      {upRows.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
          <OptionRows>{upRows.map(row)}</OptionRows>
        </div>
      )}

      {/* --- Auto-resolve (community-owned, migration 0059/0060) --------- */}
      {/* Reuses the completion-mode state (drives the hidden autoResolve
          input) but shows only the 2-way auto axis, since community-owned
          activities don't expose the Mark/Auto/Both mode. "Auto-complete
          when past" lets leadership drop occurrences on the calendar for
          scheduling without each one nagging to be marked. Multi-day events
          still default to auto via effectiveMode. */}
      {showAutoResolve && (
        <div className="mt-1 flex gap-1">
          <button
            type="button"
            onClick={() => {
              setCompletionMode("mark");
              setModeTouched(true);
            }}
            aria-pressed={effectiveMode !== "auto"}
            className={`flex-1 touch-manipulation rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors ${
              effectiveMode !== "auto"
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            }`}
          >
            Stays until marked
          </button>
          <button
            type="button"
            onClick={() => {
              setCompletionMode("auto");
              setModeTouched(true);
            }}
            aria-pressed={effectiveMode === "auto"}
            className={`flex-1 touch-manipulation rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors ${
              effectiveMode === "auto"
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            }`}
          >
            Auto-complete when past
          </button>
        </div>
      )}

      {/* --- Completion type (community-owned only, migration 0061) ------ */}
      {/* Collective: any permitted member marks the one shared occurrence
          for the whole community. Aggregate: each member marks their own
          and the occurrence shows an N/M fraction of members done. */}
      {showCompletionType && (
        <>
          <input type="hidden" name="completionType" value={completionType} />
          <div className="mt-1 flex flex-col gap-1">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setCompletionType("collective")}
                aria-pressed={completionType === "collective"}
                className={`flex-1 touch-manipulation rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors ${
                  completionType === "collective"
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                Shared (one mark)
              </button>
              <button
                type="button"
                onClick={() => setCompletionType("aggregate")}
                aria-pressed={completionType === "aggregate"}
                className={`flex-1 touch-manipulation rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors ${
                  completionType === "aggregate"
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                Per-member (3/4)
              </button>
            </div>
          </div>
        </>
      )}

      {moreRows.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((m) => !m)}
            className="flex min-h-11! w-full touch-manipulation items-center justify-between gap-3 px-3 text-left text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            <span className="shrink-0">{more ? "Fewer options" : "More options"}</span>
            <span className="flex min-w-0 items-center gap-1.5 font-normal text-zinc-500 dark:text-zinc-400">
              {!more && setCount.length > 0 && <span className="truncate">{setCount.join(", ")}</span>}
              <Chevron open={more} />
            </span>
          </button>
          <Reveal open={more}>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <OptionRows>
                {moreRows.map(row)}
                {moreActions}
              </OptionRows>
            </div>
          </Reveal>
        </div>
      ) : (
        moreActions
      )}
    </div>
  );

  function notesField() {
    return (
      <textarea
        rows={notes.includes("\n") ? 5 : 2}
        maxLength={2000}
        aria-label="Notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes"
        className={`${inputClasses} block shrink-0 resize-none`}
      />
    );
  }

  function placeField() {
    return (
      <input
        type="text"
        maxLength={120}
        aria-label="Where"
        value={place}
        onChange={(e) => setPlace(e.target.value)}
        placeholder="Where, like coffee shop"
        className={inputClasses}
      />
    );
  }

  /** One option as a row. */
  function row(p: FormPart) {
    const title = FORM_PART_LABEL[p].title;
    switch (p) {
      case "notes":
        return (
          <OpenRow key={p} title={title} value={setTo(p) ?? "None"}>
            {notesField()}
          </OpenRow>
        );
      case "place":
        return (
          <OpenRow key={p} title={title} value={setTo(p) ?? "Anywhere"}>
            {placeField()}
          </OpenRow>
        );
      case "rhythms":
        return (
          <OpenRow key={p} title={title} value={setTo(p) ?? "None"}>
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-3 gap-1">
                {RHYTHMS.filter((r) => r.more && (r.kind !== "selection" || showSelection)).map((r) => (
                  <button
                    key={r.kind}
                    type="button"
                    // A second tap goes back to Once.
                    onClick={() => setRhythmKind(rhythmKind === r.kind ? "single" : r.kind)}
                    aria-pressed={rhythmKind === r.kind}
                    className={`touch-manipulation rounded-md border px-1 py-1.5 text-xs font-medium transition-colors ${choice(rhythmKind === r.kind)}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {rhythmBoxes()}
            </div>
          </OpenRow>
        );
      case "priority":
        return <SwitchRow key={p} title={title} on={isPriority} set={setIsPriority} />;
      case "streaks":
        return <SwitchRow key={p} title="Show on Streaks" on={trackOnGrid} set={setTrackOnGrid} />;
      case "pinned":
        return <SwitchRow key={p} title="Pin on Total View" on={pinned} set={setPinned} />;
      case "missed":
        return (
          <OpenRow key={p} title={title} value={setTo(p) ?? "Moves to tomorrow"}>
            <RolloverButtonGroup
              rhythmKind={isSelection || oneDay ? "single" : rhythmKind}
              rolloverMissedDays={rolloverMissedDays}
              setRolloverMissedDays={setRolloverMissedDays}
              rolloverChangeRhythm={rolloverChangeRhythm}
              setRolloverChangeRhythm={setRolloverChangeRhythm}
            />
          </OpenRow>
        );
      case "completion":
        // You mark it, it completes itself once it's past, or both (migration 0065).
        return (
          <OpenRow key={p} title={title} value={COMPLETES[effectiveMode]}>
            <div className="flex gap-1">
              {COMPLETION_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setCompletionMode(m);
                    setModeTouched(true);
                  }}
                  aria-pressed={effectiveMode === m}
                  className={`flex-1 touch-manipulation rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors ${choice(effectiveMode === m)}`}
                >
                  {COMPLETION_MODE_LABEL[m]}
                </button>
              ))}
            </div>
          </OpenRow>
        );
      case "entry":
        return (
          <OpenRow key={p} title={title} value={setTo(p) ?? "One tap"}>
            <EntryBuilder
              activityId={activityId}
              initialWorkout={initialValues.entry_workout}
              onKind={setEntryKind}
            />
          </OpenRow>
        );
      case "preview":
        return (
          <OpenRow key={p} title={title} value="Next five weeks">
            <CalendarPreview
              todayStr={todayStr ?? initialValues.start_date}
              rhythm={previewRhythm()}
              startDate={startDate}
              endDate={isSelection || (rhythmKind === "single" && !isMultiDay) ? startDate : endDate || null}
              activityName={name}
              reminders={reminders}
              extraDates={isSelection ? extraDates : undefined}
            />
          </OpenRow>
        );
      default:
        return null;
    }
  }

  /** The numbers or dates that go with Every N Days, Target Count and Pick Dates. */
  function rhythmBoxes() {
    return (
      <>
        {rhythmKind === "interval" && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <span className="text-sm">Every</span>
            <input
              type="number"
              name="intervalDays"
              min={1}
              max={365}
              value={intervalDaysStr}
              onChange={(e) => setIntervalDaysStr(e.target.value)}
              onBlur={(e) => {
                const n = parseInt(e.target.value, 10);
                setIntervalDaysStr(
                  Number.isFinite(n) && n >= 1
                    ? String(Math.min(n, 365))
                    : "1"
                );
              }}
              className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <span className="text-sm">days</span>
            {intervalDays > 1 && (
              <span className="text-xs text-zinc-500">
                ({intervalDays - 1} day{intervalDays - 1 === 1 ? "" : "s"} rest)
              </span>
            )}
          </div>
        )}

        {rhythmKind === "frequency" && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <input
              type="number"
              name="frequencyCount"
              min={1}
              max={99}
              value={frequencyCountStr}
              onChange={(e) => setFrequencyCountStr(e.target.value)}
              className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <span className="text-sm">times per</span>
            <input
              type="number"
              name="frequencyPerCount"
              min={1}
              max={99}
              value={frequencyPerCountStr}
              onChange={(e) => setFrequencyPerCountStr(e.target.value)}
              className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <select
              name="frequencyPerUnit"
              value={frequencyPerUnit}
              onChange={(e) =>
                setFrequencyPerUnit(e.target.value as PeriodUnit)
              }
              className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="days">days</option>
              <option value="weeks">weeks</option>
              <option value="months">months</option>
            </select>
          </div>
        )}

        {/* --- Pick Dates (selection): extra one-off dates ------------- */}
        {/* Each extra date submits its own name="startDate"; the primary
            Start date below is the first. The server fans out one single
            activity per date. */}
        {isSelection && (
          <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <p className="text-xs text-zinc-500">
              Each date becomes its own one-time activity sharing the details
              above. The Start date below is the first.
            </p>
            {extraDates.length > 0 && (
              <ul className="flex flex-col gap-2">
                {extraDates.map((d, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <input
                      type="date"
                      name="startDate"
                      value={d}
                      onChange={(e) => updateExtraDate(i, e.target.value)}
                      className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <button
                      type="button"
                      onClick={() => removeExtraDate(i)}
                      className="rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={addExtraDate}
              className="self-start rounded-md border border-zinc-300 px-3 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              + Add date
            </button>
          </div>
        )}
      </>
    );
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
