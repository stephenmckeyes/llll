"use client";

// ---------------------------------------------------------------------------
// EntryBuilder — what completing an activity LOOKS like (migration 0092):
//   a small form to fill in, a workout (guided sets × reps/weight with a rest
//   timer), or, with neither checked, one tap.
//
// Drops into any <form>: it renders hidden inputs `entryKind` + `entrySchema`
// (JSON) that the create / edit actions parse with the shared validators.
//
// Edit mode (activityId given): the CURRENT schema is fetched from the
// server first and the hidden inputs only render once it has loaded — so a
// save before that (or from a caller whose data lacks entry_kind) leaves the
// stored form/workout untouched instead of wiping it.
// ---------------------------------------------------------------------------

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { keepPlanSeed } from "@/lib/ui/plan-seed";

import { Check } from "./check";

import { getActivityEntrySchema } from "@/app/actions/entries";
import {
  FORM_FIELD_TYPE_LABEL,
  FORM_FIELD_TYPES,
  newEntryId,
  type EntryKind,
  type FormField,
  type FormFieldType,
  type FormSchema,
  type WorkoutPlan,
} from "@/lib/domain/entries";

import { ExerciseEditor, blankDraft, browserUnits, chip, draftOf, move, toWorkoutPlan, type WorkoutDraft } from "./exercise-editor";

const input =
  "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const smallInput =
  "w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800";

// Editable drafts keep numbers as strings so inputs can be cleared mid-edit.
type FieldDraft = {
  id: string;
  type: FormFieldType;
  label: string;
  required: boolean;
  help: string;
  unit: string;
  min: string;
  max: string;
  optionsText: string;
};
const numOrUndef = (s: string) => {
  const n = s.trim() === "" ? NaN : Number(s);
  return Number.isFinite(n) ? n : undefined;
};

function newField(): FieldDraft {
  return {
    id: newEntryId("f"),
    type: "short_text",
    label: "",
    required: false,
    help: "",
    unit: "",
    min: "",
    max: "",
    optionsText: "",
  };
}

function fieldFromSchema(f: FormField): FieldDraft {
  return {
    id: f.id,
    type: f.type,
    label: f.label,
    required: f.required,
    help: f.help ?? "",
    unit: f.unit ?? "",
    min: f.min !== undefined ? String(f.min) : "",
    max: f.max !== undefined ? String(f.max) : "",
    optionsText: (f.options ?? []).join("\n"),
  };
}

function toFormSchema(fields: FieldDraft[]): FormSchema {
  return {
    fields: fields.map((d) => {
      const f: FormField = {
        id: d.id,
        type: d.type,
        label: d.label.trim(),
        required: d.required,
      };
      if (d.help.trim()) f.help = d.help.trim();
      if (d.type === "number") {
        if (d.unit.trim()) f.unit = d.unit.trim();
        const min = numOrUndef(d.min);
        const max = numOrUndef(d.max);
        if (min !== undefined) f.min = min;
        if (max !== undefined) f.max = max;
      }
      if (d.type === "scale") {
        f.min = numOrUndef(d.min) ?? 1;
        f.max = numOrUndef(d.max) ?? 5;
      }
      if (d.type === "single_select" || d.type === "multi_select") {
        f.options = d.optionsText
          .split("\n")
          .map((o) => o.trim())
          .filter(Boolean);
      }
      return f;
    }),
  };
}

export function EntryBuilder({
  activityId,
  initialWorkout,
  offer = true,
  before = null,
  toPlan = false,
}: {
  activityId?: string;
  /** Start a new activity on this workout (e.g. an adventure's hike). */
  initialWorkout?: WorkoutPlan;
  /** Off where there's nothing to fill in: then only what stands beside it shows. */
  offer?: boolean;
  /** Another checkbox on the same line. */
  before?: React.ReactNode;
  /** Offer to build a whole workout plan around it. */
  toPlan?: boolean;
}) {
  const router = useRouter();
  const [loaded, setLoaded] = useState(!activityId);
  /** Null is one tap. */
  const [kind, setKind] = useState<EntryKind | null>(
    initialWorkout ? "workout" : null
  );
  const [fields, setFields] = useState<FieldDraft[]>(() => [newField()]);
  const [workout, setWorkout] = useState<WorkoutDraft>(() => (initialWorkout ? draftOf(initialWorkout) : blankDraft()));

  useEffect(() => {
    if (!activityId) return;
    let cancelled = false;
    void getActivityEntrySchema(activityId)
      .then((res) => {
        if (cancelled) return;
        if (res?.kind === "form") {
          const s = res.schema as FormSchema;
          setFields(s.fields.map(fieldFromSchema));
        } else if (res?.kind === "workout") {
          setWorkout(draftOf(res.schema as WorkoutPlan));
        }
        setKind(res?.kind ?? null);
        setLoaded(true);
      })
      .catch(() => {
        // Leave hidden inputs unrendered → the save won't touch the entry.
      });
    return () => {
      cancelled = true;
    };
  }, [activityId]);

  // Not offered here (changing one day, or a group's): only what stands beside it.
  if (!offer) return before;

  const schemaJson =
    kind === "form"
      ? JSON.stringify(toFormSchema(fields))
      : kind === "workout"
        ? JSON.stringify(toWorkoutPlan(workout))
        : "";

  if (!loaded) {
    return <div className="mt-3 h-9 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />;
  }

  function patchField(i: number, p: Partial<FieldDraft>) {
    setFields((fs) => fs.map((f, idx) => (idx === i ? { ...f, ...p } : f)));
  }

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="entryKind" value={kind ?? ""} />
      <input type="hidden" name="entrySchema" value={schemaJson} />
      <div className="flex flex-wrap gap-x-6">
        {before}
        {offer && (
          <>
            <Check on={kind === "form"} set={(on) => setKind(on ? "form" : null)}>
              Form
            </Check>
            <Check
              on={kind === "workout"}
              set={(on) => {
                setKind(on ? "workout" : null);
                // Nothing measured yet: start in the units this browser uses.
                if (on && !workout.exercises.some((x) => x.type || x.weight || x.name)) setWorkout({ ...blankDraft(), ...browserUnits() });
              }}
            >
              Workout
            </Check>
          </>
        )}
      </div>

      {kind === "form" && (
        <div className="flex flex-col gap-2">
          {fields.map((f, i) => (
            <div
              key={f.id}
              className="flex flex-col gap-2 rounded-md border border-zinc-200 p-2 dark:border-zinc-800"
            >
              <div className="flex gap-2">
                <input
                  value={f.label}
                  onChange={(e) => patchField(i, { label: e.target.value })}
                  placeholder={`Question ${i + 1}`}
                  maxLength={120}
                  aria-label={`Field ${i + 1} label`}
                  className={input}
                />
                <select
                  value={f.type}
                  onChange={(e) => patchField(i, { type: e.target.value as FormFieldType })}
                  aria-label={`Field ${i + 1} type`}
                  className="shrink-0 rounded-md border border-zinc-300 bg-white px-1.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {FORM_FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {FORM_FIELD_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
              <input
                value={f.help}
                onChange={(e) => patchField(i, { help: e.target.value })}
                placeholder="Hint (optional)"
                maxLength={200}
                aria-label={`Field ${i + 1} hint`}
                className={`${input} text-xs`}
              />
              {f.type === "number" && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  <input
                    value={f.unit}
                    onChange={(e) => patchField(i, { unit: e.target.value })}
                    placeholder="unit"
                    maxLength={12}
                    aria-label="Unit"
                    className={smallInput}
                  />
                  <input
                    value={f.min}
                    onChange={(e) => patchField(i, { min: e.target.value })}
                    placeholder="min"
                    inputMode="decimal"
                    aria-label="Minimum"
                    className={smallInput}
                  />
                  <input
                    value={f.max}
                    onChange={(e) => patchField(i, { max: e.target.value })}
                    placeholder="max"
                    inputMode="decimal"
                    aria-label="Maximum"
                    className={smallInput}
                  />
                </div>
              )}
              {f.type === "scale" && (
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <input
                    value={f.min}
                    onChange={(e) => patchField(i, { min: e.target.value })}
                    placeholder="1"
                    inputMode="numeric"
                    aria-label="Scale from"
                    className={smallInput}
                  />
                  <span>to</span>
                  <input
                    value={f.max}
                    onChange={(e) => patchField(i, { max: e.target.value })}
                    placeholder="5"
                    inputMode="numeric"
                    aria-label="Scale to"
                    className={smallInput}
                  />
                </div>
              )}
              {(f.type === "single_select" || f.type === "multi_select") && (
                <textarea
                  value={f.optionsText}
                  onChange={(e) => patchField(i, { optionsText: e.target.value })}
                  placeholder={"One option per line"}
                  rows={3}
                  aria-label="Options"
                  className={`${input} text-xs`}
                />
              )}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => patchField(i, { required: !f.required })}
                  aria-pressed={f.required}
                  className={chip(f.required)}
                >
                  Required
                </button>
                <span className="flex-1" />
                <button type="button" onClick={() => setFields((fs) => move(fs, i, -1))} disabled={i === 0} className={iconBtn} aria-label="Move up">
                  ↑
                </button>
                <button type="button" onClick={() => setFields((fs) => move(fs, i, 1))} disabled={i === fields.length - 1} className={iconBtn} aria-label="Move down">
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => setFields((fs) => (fs.length > 1 ? fs.filter((_, idx) => idx !== i) : fs))}
                  disabled={fields.length <= 1}
                  className={iconBtn}
                  aria-label="Remove field"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          {fields.length < 30 && (
            <button
              type="button"
              onClick={() => setFields((fs) => [...fs, newField()])}
              className="self-start rounded-md border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
            >
              + Add field
            </button>
          )}
        </div>
      )}

      {kind === "workout" && <ExerciseEditor draft={workout} onChange={setWorkout} />}
      {kind === "workout" && !activityId && toPlan && workout.exercises.some((x) => x.type || x.name.trim()) && (
        <button
          type="button"
          onClick={(e) => {
            const named = e.currentTarget.form?.elements.namedItem("name");
            const list = workout.exercises.filter((x) => x.type || x.name.trim());
            keepPlanSeed({ name: named instanceof HTMLInputElement ? named.value : "", workout: toWorkoutPlan({ ...workout, exercises: list }) });
            router.push("/levels/workout");
          }}
          className="flex min-h-11 items-center justify-center gap-1 self-center px-3 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
        >
          Make it a full workout plan
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}
