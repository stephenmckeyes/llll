"use client";

// The exercises of a workout: sets of reps or seconds with a weight and a rest, or a
// run, hike, ride, swim or ski with a distance. Used by the activity form and the
// workout plan. The parent keeps the draft.

import { useId } from "react";

import {
  BLANK_CARDIO,
  cardioToDraft,
  hasClimb,
  draftToCardio,
  type CardioDraft,
  type CardioType,
  type DistUnit,
} from "@/lib/domain/cardio";
import { newEntryId, type WeightUnit, type WorkoutPlan } from "@/lib/domain/entries";
import { LIFTS, matchLift } from "@/lib/domain/strength";
import { readDistanceUnit } from "@/lib/ui/distance-unit-client";

import { CARDIO_NAME, CardioFields } from "./cardio-fields";

const input =
  "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const smallInput =
  "w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800";

export function chip(active: boolean) {
  return `touch-manipulation rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
    active
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;
}

// Drafts keep numbers as strings so inputs can be cleared mid-edit.
export type ExerciseDraft = {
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
export type WorkoutDraft = { exercises: ExerciseDraft[]; unit: WeightUnit; distUnit: DistUnit };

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
export function newExercise(type: CardioType | null = null): ExerciseDraft {
  return {
    id: newEntryId("x"),
    name: "",
    sets: type ? "1" : "3",
    target: "10",
    measure: "reps",
    weight: "",
    restSec: type ? "0" : "90",
    type,
    cardio: BLANK_CARDIO,
  };
}

export const draftOf = (plan: WorkoutPlan): WorkoutDraft => ({
  exercises: plan.exercises.map((e) => exerciseDraft(e, plan)),
  unit: plan.unit,
  distUnit: plan.distUnit ?? "km",
});
/** One blank set exercise. */
export const blankDraft = (): WorkoutDraft => ({ exercises: [newExercise()], unit: "kg", distUnit: "km" });
/** Miles go with pounds. */
export const browserUnits = (): Pick<WorkoutDraft, "unit" | "distUnit"> => {
  const distUnit = readDistanceUnit();
  return { distUnit, unit: distUnit === "mi" ? "lb" : "kg" };
};

export function toWorkoutPlan({ exercises, unit, distUnit }: WorkoutDraft): WorkoutPlan {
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

export function move<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function ExerciseEditor({
  draft,
  onChange,
  min = 1,
  first = null,
}: {
  draft: WorkoutDraft;
  onChange: (draft: WorkoutDraft) => void;
  /** Fewest there can be. */
  min?: number;
  /** What a new one starts as. Null is sets. */
  first?: CardioType | null;
}) {
  const names = useId();
  const { exercises, unit, distUnit } = draft;
  const hasCardio = exercises.some((x) => x.type);
  const hasSets = exercises.some((x) => !x.type);
  const hasHike = exercises.some((x) => x.type === "hike");
  const set = (xs: ExerciseDraft[]) => onChange({ ...draft, exercises: xs });
  const patch = (i: number, p: Partial<ExerciseDraft>) => set(exercises.map((x, idx) => (idx === i ? { ...x, ...p } : x)));

  /** The first distance decides the units: the ones this browser uses. */
  const units = (): Partial<WorkoutDraft> => {
    const { distUnit: d, unit: w } = browserUnits();
    return { distUnit: d, ...(exercises.every((x) => !x.weight) ? { unit: w } : {}) };
  };
  function pickType(i: number, t: "sets" | CardioType) {
    const p: Partial<ExerciseDraft> = t === "sets" ? { type: null, sets: "3", restSec: "90" } : { type: t, sets: "1", restSec: "0" };
    onChange({
      ...draft,
      ...(t !== "sets" && !hasCardio ? units() : {}),
      exercises: exercises.map((x, idx) => (idx === i ? { ...x, ...p } : x)),
    });
  }
  const add = () =>
    onChange({ ...draft, ...(exercises.length === 0 ? units() : {}), exercises: [...exercises, newExercise(first)] });

  return (
    <div className="flex flex-col gap-2">
      {exercises.length > 0 && (
        <div className="flex gap-1">
              {(hasSets || hasHike) &&
                (["kg", "lb"] as const).map((u) => (
                  <button key={u} type="button" onClick={() => onChange({ ...draft, unit: u })} className={chip(unit === u)}>
                    {u}
                  </button>
                ))}
              {hasCardio &&
                (["km", "mi"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onChange({ ...draft, distUnit: u })}
                    className={`${chip(distUnit === u)} ${u === "km" && (hasSets || hasHike) ? "ml-3" : ""}`}
                  >
                    {u}
                  </button>
                ))}
        </div>
      )}
      {/* Names that count toward strength; anything else can still be typed. */}
      <datalist id={names}>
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
              onChange={(e) => patch(i, { name: e.target.value })}
              placeholder={x.type ? CARDIO_NAME[x.type] : `Exercise ${i + 1} (e.g. Squat)`}
              maxLength={80}
              list={x.type ? undefined : names}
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
              onChange={(cardio) => patch(i, { cardio })}
            />
          )}
          {x.type && x.type !== "hike" && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <input
                value={x.sets}
                onChange={(e) => patch(i, { sets: e.target.value })}
                inputMode="numeric"
                aria-label="Repeats"
                className={`${smallInput} w-12`}
              />
              <span>times, rest</span>
              <input
                value={x.restSec}
                onChange={(e) => patch(i, { restSec: e.target.value })}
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
              onChange={(e) => patch(i, { sets: e.target.value })}
              inputMode="numeric"
              aria-label="Sets"
              className={`${smallInput} w-12`}
            />
            <span>sets ×</span>
            <input
              value={x.target}
              onChange={(e) => patch(i, { target: e.target.value })}
              inputMode="numeric"
              placeholder="—"
              aria-label={x.measure === "seconds" ? "Seconds per set" : "Reps per set"}
              className={`${smallInput} w-14`}
            />
            <button
              type="button"
              onClick={() =>
                patch(i, { measure: x.measure === "reps" ? "seconds" : "reps" })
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
                onChange={(e) => patch(i, { weight: e.target.value })}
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
                onChange={(e) => patch(i, { restSec: e.target.value })}
                inputMode="numeric"
                aria-label="Rest seconds"
                className={`${smallInput} w-14`}
              />
              <span>s</span>
            </span>
          </div>}
          <div className="flex justify-end gap-1">
            <button type="button" onClick={() => set(move(exercises, i, -1))} disabled={i === 0} className={iconBtn} aria-label="Move up">
              ↑
            </button>
            <button type="button" onClick={() => set(move(exercises, i, 1))} disabled={i === exercises.length - 1} className={iconBtn} aria-label="Move down">
              ↓
            </button>
            <button
              type="button"
              onClick={() => set(exercises.filter((_, idx) => idx !== i))}
              disabled={exercises.length <= min}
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
          onClick={() => add()}
          className="self-start rounded-md border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
        >
          + Add exercise
        </button>
      )}
    </div>
  );
}
