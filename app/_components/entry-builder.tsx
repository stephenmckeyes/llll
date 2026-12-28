"use client";

// ---------------------------------------------------------------------------
// EntryBuilder — what completing an activity LOOKS like (migration 0092):
//   One tap (classic Complete) · Form (fill a small form) · Workout (guided
//   sets × reps/weight with a rest timer).
//
// Drops into any <form>: it renders hidden inputs `entryKind` + `entrySchema`
// (JSON) that the create / edit actions parse with the shared validators.
//
// Edit mode (activityId given): the CURRENT schema is fetched from the
// server first and the hidden inputs only render once it has loaded — so a
// save before that (or from a caller whose data lacks entry_kind) leaves the
// stored form/workout untouched instead of wiping it.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

import { getActivityEntrySchema } from "@/app/actions/entries";
import {
  FORM_FIELD_TYPE_LABEL,
  FORM_FIELD_TYPES,
  newEntryId,
  type EntryKind,
  type FormField,
  type FormFieldType,
  type FormSchema,
  type WeightUnit,
  type WorkoutPlan,
} from "@/lib/domain/entries";

import {
  BLANK_CARDIO,
  cardioToDraft,
  hasClimb,
  draftToCardio,
  type CardioDraft,
  type CardioType,
  type DistUnit,
} from "@/lib/domain/cardio";
import { LIFTS, matchLift } from "@/lib/domain/strength";
import { readDistanceUnit } from "@/lib/ui/distance-unit-client";

import { CARDIO_NAME, CardioFields } from "./cardio-fields";

const input =
  "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const smallInput =
  "w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800";

function chip(active: boolean) {
  return `touch-manipulation rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
    active
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;
}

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
type ExerciseDraft = {
  id: string;
  name: string;
  sets: string;
  target: string;
  measure: "reps" | "seconds";
  weight: string;
  restSec: string;
  /** null = sets of reps / seconds. */
  type: CardioType | null;
  cardio: CardioDraft;
};

function exerciseDraft(e: WorkoutPlan["exercises"][number], plan: WorkoutPlan): ExerciseDraft {
  return {
    id: e.id,
    name: e.name,
    sets: String(e.sets),
    target: e.target === null ? "" : String(e.target),
    measure: e.measure,
    weight: e.weight === null ? "" : String(e.weight),
    restSec: String(e.restSec),
    type: e.type ?? null,
    cardio: e.type ? cardioToDraft(e, plan.distUnit ?? "km", plan.unit, e.type) : BLANK_CARDIO,
  };
}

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
function newExercise(): ExerciseDraft {
  return {
    id: newEntryId("x"),
    name: "",
    sets: "3",
    target: "10",
    measure: "reps",
    weight: "",
    restSec: "90",
    type: null,
    cardio: BLANK_CARDIO,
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

function toWorkoutPlan(
  exercises: ExerciseDraft[],
  unit: WeightUnit,
  distUnit: DistUnit
): WorkoutPlan {
  return {
    unit,
    distUnit,
    exercises: exercises.map((d) => {
      if (d.type) {
        const c = draftToCardio(d.cardio, distUnit, unit, d.type);
        return {
          id: d.id,
          name: d.name.trim() || CARDIO_NAME[d.type],
          sets: Math.max(1, Math.min(20, Math.round(numOrUndef(d.sets) ?? 1))),
          target: null,
          measure: "reps" as const,
          weight: null,
          restSec: Math.max(0, Math.min(900, Math.round(numOrUndef(d.restSec) ?? 0))),
          type: d.type,
          distanceM: c.distanceM,
          climbM: hasClimb(d.type) ? c.climbM : null,
          packKg: d.type === "hike" ? c.packKg : null,
        };
      }
      const target = numOrUndef(d.target);
      const weight = numOrUndef(d.weight);
      return {
        id: d.id,
        name: d.name.trim(),
        sets: Math.max(1, Math.min(20, Math.round(numOrUndef(d.sets) ?? 1))),
        target: target === undefined ? null : Math.max(0, Math.round(target)),
        measure: d.measure,
        weight: weight === undefined || weight <= 0 ? null : weight,
        restSec: Math.max(0, Math.min(900, Math.round(numOrUndef(d.restSec) ?? 0))),
      };
    }),
  };
}

function move<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function EntryBuilder({
  activityId,
  initialWorkout,
  onSchemaChange,
}: {
  activityId?: string;
  /** Start a new activity on this workout (e.g. an adventure's hike). */
  initialWorkout?: WorkoutPlan;
  /** Fires with the current kind + schema once loaded and on every edit
   *  (lets the Goal field offer this activity's numbers as goal metrics). */
  onSchemaChange?: (kind: EntryKind | null, schema: unknown) => void;
}) {
  const [loaded, setLoaded] = useState(!activityId);
  const [kind, setKind] = useState<EntryKind | null>(
    initialWorkout ? "workout" : null
  );
  const [fields, setFields] = useState<FieldDraft[]>(() => [newField()]);
  const [exercises, setExercises] = useState<ExerciseDraft[]>(() =>
    initialWorkout
      ? initialWorkout.exercises.map((e) => exerciseDraft(e, initialWorkout))
      : [newExercise()]
  );
  const [unit, setUnit] = useState<WeightUnit>(initialWorkout?.unit ?? "kg");
  const [distUnit, setDistUnit] = useState<DistUnit>(initialWorkout?.distUnit ?? "km");
  const hasCardio = exercises.some((x) => x.type);
  const hasSets = exercises.some((x) => !x.type);
  const hasHike = exercises.some((x) => x.type === "hike");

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
          const p = res.schema as WorkoutPlan;
          setUnit(p.unit);
          setDistUnit(p.distUnit ?? "km");
          setExercises(p.exercises.map((e) => exerciseDraft(e, p)));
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

  // Report changes upward (after load, so an unloaded edit form reports nothing).
  const reportRef = useRef(onSchemaChange);
  useEffect(() => {
    reportRef.current = onSchemaChange;
  }, [onSchemaChange]);
  const schemaKey =
    kind === "form"
      ? JSON.stringify(toFormSchema(fields))
      : kind === "workout"
        ? JSON.stringify(toWorkoutPlan(exercises, unit, distUnit))
        : "";
  useEffect(() => {
    if (!loaded) return;
    reportRef.current?.(kind, schemaKey ? JSON.parse(schemaKey) : null);
  }, [loaded, kind, schemaKey]);

  const schemaJson =
    kind === "form"
      ? JSON.stringify(toFormSchema(fields))
      : kind === "workout"
        ? JSON.stringify(toWorkoutPlan(exercises, unit, distUnit))
        : "";

  if (!loaded) {
    return <div className="mt-3 h-9 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />;
  }

  function patchField(i: number, p: Partial<FieldDraft>) {
    setFields((fs) => fs.map((f, idx) => (idx === i ? { ...f, ...p } : f)));
  }
  function patchExercise(i: number, p: Partial<ExerciseDraft>) {
    setExercises((xs) => xs.map((x, idx) => (idx === i ? { ...x, ...p } : x)));
  }

  function pickType(i: number, t: "sets" | CardioType) {
    // First distance of the plan: use the unit this browser uses.
    if (t !== "sets" && !hasCardio) {
      const u = readDistanceUnit();
      setDistUnit(u);
      if (exercises.every((x) => !x.weight)) setUnit(u === "mi" ? "lb" : "kg");
    }
    patchExercise(i, t === "sets" ? { type: null, sets: "3", restSec: "90" } : { type: t, sets: "1", restSec: "0" });
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <input type="hidden" name="entryKind" value={kind ?? ""} />
      <input type="hidden" name="entrySchema" value={schemaJson} />
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => setKind(null)} className={chip(kind === null)}>
          ✓ One tap
        </button>
        <button type="button" onClick={() => setKind("form")} className={chip(kind === "form")}>
          📋 Form
        </button>
        <button type="button" onClick={() => setKind("workout")} className={chip(kind === "workout")}>
          🏋 Workout
        </button>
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

      {kind === "workout" && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-1">
            {(hasSets || hasHike) &&
              (["kg", "lb"] as const).map((u) => (
                <button key={u} type="button" onClick={() => setUnit(u)} className={chip(unit === u)}>
                  {u}
                </button>
              ))}
            {hasCardio &&
              (["km", "mi"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setDistUnit(u)}
                  className={`${chip(distUnit === u)} ${u === "km" && (hasSets || hasHike) ? "ml-3" : ""}`}
                >
                  {u}
                </button>
              ))}
          </div>
          {/* Names that count toward strength; anything else can still be typed. */}
          <datalist id="lift-names">
            {LIFTS.map((l) => (
              <option key={l.key} value={l.name} />
            ))}
          </datalist>
          {exercises.map((x, i) => (
            <div
              key={x.id}
              className="flex flex-col gap-2 rounded-md border border-zinc-200 p-2 dark:border-zinc-800"
            >
              <div className="flex gap-2">
                <input
                  value={x.name}
                  onChange={(e) => patchExercise(i, { name: e.target.value })}
                  placeholder={x.type ? CARDIO_NAME[x.type] : `Exercise ${i + 1} (e.g. Squat)`}
                  maxLength={80}
                  list={x.type ? undefined : "lift-names"}
                  aria-label={`Exercise ${i + 1} name`}
                  className={input}
                />
                <select
                  value={x.type ?? "sets"}
                  onChange={(e) => pickType(i, e.target.value as "sets" | CardioType)}
                  aria-label={`Exercise ${i + 1} type`}
                  className="shrink-0 rounded-md border border-zinc-300 bg-white px-1.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="sets">Sets</option>
                  <option value="run">Run</option>
                  <option value="hike">Hike / walk</option>
                  <option value="bike">Ride</option>
                  <option value="swim">Pool swim</option>
                  <option value="ski">Cross-country ski</option>
                </select>
              </div>
              {x.type && (
                <CardioFields
                  type={x.type}
                  planning
                  value={x.cardio}
                  distUnit={distUnit}
                  weightUnit={unit}
                  onChange={(cardio) => patchExercise(i, { cardio })}
                />
              )}
              {x.type && x.type !== "hike" && (
                <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                  <input
                    value={x.sets}
                    onChange={(e) => patchExercise(i, { sets: e.target.value })}
                    inputMode="numeric"
                    aria-label="Repeats"
                    className={`${smallInput} w-12`}
                  />
                  <span>times, rest</span>
                  <input
                    value={x.restSec}
                    onChange={(e) => patchExercise(i, { restSec: e.target.value })}
                    inputMode="numeric"
                    aria-label="Rest seconds"
                    className={`${smallInput} w-14`}
                  />
                  <span>s</span>
                </div>
              )}
              {!x.type && <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                <input
                  value={x.sets}
                  onChange={(e) => patchExercise(i, { sets: e.target.value })}
                  inputMode="numeric"
                  aria-label="Sets"
                  className={`${smallInput} w-12`}
                />
                <span>sets ×</span>
                <input
                  value={x.target}
                  onChange={(e) => patchExercise(i, { target: e.target.value })}
                  inputMode="numeric"
                  placeholder="—"
                  aria-label={x.measure === "seconds" ? "Seconds per set" : "Reps per set"}
                  className={`${smallInput} w-14`}
                />
                <button
                  type="button"
                  onClick={() =>
                    patchExercise(i, { measure: x.measure === "reps" ? "seconds" : "reps" })
                  }
                  title="Switch between reps and seconds"
                  className="rounded border border-zinc-300 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  {x.measure === "reps" ? "reps" : "sec"}
                </button>
                {/* Each label stays with its box when the row wraps. */}
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span>{matchLift(x.name)?.load === "body" ? "+" : "@"}</span>
                  <input
                    value={x.weight}
                    onChange={(e) => patchExercise(i, { weight: e.target.value })}
                    inputMode="decimal"
                    placeholder="—"
                    aria-label="Weight"
                    className={`${smallInput} w-16`}
                  />
                  <span>{matchLift(x.name)?.load === "each" ? `${unit} each` : unit}</span>
                </span>
                <span className="ml-1 inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span>rest</span>
                  <input
                    value={x.restSec}
                    onChange={(e) => patchExercise(i, { restSec: e.target.value })}
                    inputMode="numeric"
                    aria-label="Rest seconds"
                    className={`${smallInput} w-14`}
                  />
                  <span>s</span>
                </span>
              </div>}
              <div className="flex justify-end gap-1">
                <button type="button" onClick={() => setExercises((xs) => move(xs, i, -1))} disabled={i === 0} className={iconBtn} aria-label="Move up">
                  ↑
                </button>
                <button type="button" onClick={() => setExercises((xs) => move(xs, i, 1))} disabled={i === exercises.length - 1} className={iconBtn} aria-label="Move down">
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => setExercises((xs) => (xs.length > 1 ? xs.filter((_, idx) => idx !== i) : xs))}
                  disabled={exercises.length <= 1}
                  className={iconBtn}
                  aria-label="Remove exercise"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          {exercises.length < 30 && (
            <button
              type="button"
              onClick={() => setExercises((xs) => [...xs, newExercise()])}
              className="self-start rounded-md border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
            >
              + Add exercise
            </button>
          )}
        </div>
      )}
    </div>
  );
}
