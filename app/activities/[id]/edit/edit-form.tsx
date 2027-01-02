"use client";

// The edit page's form: the same fields as Add Activity. A repeating activity
// opened from one of its days can change just that day, or every one.

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";

import { ActivityFormFields, type ActivityFormInitial } from "@/app/_components/activity-form-fields";
import { saveActivity, saveOneDay, type SaveState } from "@/app/actions/edit-activity";
import { oneDayInitial, type DayRow } from "@/lib/domain/edit-one-day";
import type { TagMap } from "@/lib/domain/tags";

type Whole = ActivityFormInitial & { place: string | null };

export function EditForm({
  activityId,
  whole,
  day,
  tagMap,
  todayStr,
  back,
}: {
  activityId: string;
  whole: Whole;
  /** The day it was opened from, when it repeats. */
  day: { id: string; label: string; canSplit: boolean; row: DayRow } | null;
  tagMap: TagMap;
  todayStr: string;
  back: string;
}) {
  const [justDay, setJustDay] = useState(day !== null);
  const [touched, setTouched] = useState(false);

  function pick(just: boolean) {
    if (just === justDay) return;
    if (touched && !window.confirm("Switch and lose what you changed?")) return;
    setTouched(false);
    setJustDay(just);
  }

  return (
    <>
      {day && (
        <div
          role="group"
          aria-label="Change"
          className="grid grid-cols-2 gap-2"
        >
          {[true, false].map((just) => (
            <button
              key={String(just)}
              type="button"
              aria-pressed={justDay === just}
              onClick={() => pick(just)}
              className={`flex min-h-16 touch-manipulation flex-col items-start justify-center rounded-xl border-2 px-3.5 py-2 text-left transition-colors ${
                justDay === just
                  ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-800"
                  : "border-zinc-300 hover:border-zinc-500 dark:border-zinc-700 dark:hover:border-zinc-500"
              }`}
            >
              <span className="font-display text-lg font-semibold leading-tight">
                {just ? `Just ${day.label}` : whole.rhythm.type === "single" ? "Every day" : "Every time"}
              </span>
              <span className={`text-sm leading-tight ${justDay === just ? "text-emerald-50" : "text-zinc-600 dark:text-zinc-400"}`}>
                {just ? "The rest stay as they are" : whole.rhythm.type === "single" ? "The whole event" : "This and all the others"}
              </span>
            </button>
          ))}
        </div>
      )}
      <Fields
        // Each side opens with its own values.
        key={String(justDay)}
        activityId={activityId}
        whole={whole}
        day={justDay ? day : null}
        tagMap={tagMap}
        todayStr={todayStr}
        back={back}
        onTouched={() => setTouched(true)}
      />
    </>
  );
}

function Fields({
  activityId,
  whole,
  day,
  tagMap,
  todayStr,
  back,
  onTouched,
}: {
  activityId: string;
  whole: Whole;
  day: { id: string; canSplit: boolean; row: DayRow } | null;
  tagMap: TagMap;
  todayStr: string;
  back: string;
  onTouched: () => void;
}) {
  const router = useRouter();
  const [leaving, startLeaving] = useTransition();
  const save = day ? saveOneDay.bind(null, day.id) : saveActivity.bind(null, activityId);
  const [state, action, saving] = useActionState<SaveState, FormData>(async (prev, fd) => {
    const res = await save(prev, fd);
    if (res && "ok" in res) startLeaving(() => router.replace(back));
    return res;
  }, null);
  const busy = saving || leaving;

  const initial: ActivityFormInitial = day
    ? {
        ...whole,
        ...oneDayInitial(whole, day.row),
        rhythm: { type: "single" },
      }
    : whole;
  const canSplit = day?.canSplit ?? true;

  return (
    <form
      action={action}
      onInput={onTouched}
      onKeyDown={(e) => {
        // Enter in a field shouldn't save a half-made change.
        const { tagName } = e.target as HTMLElement;
        if (e.key === "Enter" && tagName !== "TEXTAREA" && tagName !== "BUTTON") e.preventDefault();
      }}
      className="flex w-full min-w-0 max-w-full flex-1 flex-col gap-2"
    >
      <ActivityFormFields
        initialValues={initial}
        tagMap={tagMap}
        todayStr={todayStr}
        oneDay={day !== null}
        showReminders={canSplit}
        showEntry={canSplit}
        // Only something with a form or workout has one to load.
        activityId={whole.entry_kind ? activityId : undefined}
      />

      {state && "error" in state && (
        <p
          role="alert"
          className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {state.error}
        </p>
      )}

      <div
        className="sticky bottom-0 z-20 -mx-6 mt-auto flex justify-end border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <button
          type="submit"
          disabled={busy}
          className="min-h-11! min-w-32 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
