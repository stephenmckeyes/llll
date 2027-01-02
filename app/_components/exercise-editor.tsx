"use client";

// The exercises of a workout. Every kind has the same four boxes in the same places:
// sets, how much of it (reps, time or distance), how hard (weight or climb), and rest.
// What a box is measured in is picked right above it. Two that are linked are a superset.
// Used by the activity form and the workout plan. The parent keeps the draft.

import type { ReactNode } from "react";

import {
  cardioToDraft,
  distUnitOf,
  draftToCardio,
  hasClimb,
  type CardioType,
  type DistIn,
  type DistUnit,
} from "@/lib/domain/cardio";
import { newEntryId, trimNum, type WeightUnit, type WorkoutPlan } from "@/lib/domain/entries";
import { matchLift } from "@/lib/domain/strength";
import { readDistanceUnit } from "@/lib/ui/distance-unit-client";

import { CARDIO_NAME } from "./cardio-fields";
import { ExerciseName } from "./exercise-name";

const field =
  "min-h-10 w-full min-w-0 rounded-md border border-zinc-300 bg-white text-sm dark:border-zinc-700 dark:bg-zinc-900";
const iconBtn =
  "flex h-10 w-8 items-center justify-center rounded-md text-sm text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-25 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

export function chip(active: boolean) {
  return `touch-manipulation rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
    active
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;
}

/** What the second box counts. */
type Amount = "reps" | "sec" | "min" | DistIn;

// Drafts keep numbers as strings so inputs can be cleared mid-edit.
export type ExerciseDraft = {
  id: string;
  name: string;
  /** null = lifting: sets of reps or time with a weight. */
  type: CardioType | null;
  sets: string;
  amount: string;
  in: Amount;
  weight: string;
  climb: string;
  pack: string;
  /** Which of the two a hike's third box shows. */
  hard: "climb" | "pack";
  rest: string;
  restIn: "s" | "min";
  /** A superset with the one below. */
  withNext: boolean;
};
export type WorkoutDraft = { exercises: ExerciseDraft[]; unit: WeightUnit; distUnit: DistUnit };

const LIFTING: Amount[] = ["reps", "sec", "min"];
const amountsOf = (type: CardioType | null, u: DistUnit): Amount[] =>
  !type
    ? LIFTING
    : type === "swim"
      ? u === "mi"
        ? ["yd", "m", "min"]
        : ["m", "yd", "min"]
      : u === "mi"
        ? ["mi", "km", "m", "min"]
        : ["km", "mi", "m", "min"];
const AMOUNT: Record<Amount, { short: string; long: string }> = {
  reps: { short: "Reps", long: "Reps" },
  sec: { short: "Seconds", long: "Seconds" },
  min: { short: "Minutes", long: "Minutes" },
  m: { short: "Meters", long: "Meters" },
  yd: { short: "Yards", long: "Yards" },
  km: { short: "Km", long: "Kilometers" },
  mi: { short: "Miles", long: "Miles" },
};
const DEFAULTS = {
  lifting: { sets: "3", amount: "10", rest: "90" },
  cardio: { sets: "1", amount: "", rest: "0" },
};

const num = (s: string) => {
  const n = s.trim() === "" ? NaN : Number(s.trim().replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
};

function exerciseDraft(e: WorkoutPlan["exercises"][number], plan: WorkoutPlan): ExerciseDraft {
  const u = plan.distUnit ?? "km";
  const c = cardioToDraft({ ...e, timeSec: null }, u, plan.unit, e.type, e.distIn);
  const long = e.measure === "seconds" && e.target !== null && e.target >= 60 && e.target % 60 === 0;
  const restMin = e.restSec >= 120 && e.restSec % 60 === 0;
  return {
    id: e.id,
    name: e.name,
    type: e.type ?? null,
    sets: String(e.sets),
    ...(e.type
      ? e.timeSec
        ? { amount: trimNum(e.timeSec / 60), in: "min" as const }
        : { amount: c.dist, in: e.distIn ?? (distUnitOf(u, e.type).name as DistIn) }
      : {
          amount: e.target === null ? "" : String(long ? e.target / 60 : e.target),
          in: e.measure === "reps" ? ("reps" as const) : long ? ("min" as const) : ("sec" as const),
        }),
    weight: e.weight === null ? "" : trimNum(e.weight),
    climb: c.climb,
    pack: c.pack,
    hard: c.pack && !c.climb ? "pack" : "climb",
    rest: String(restMin ? e.restSec / 60 : e.restSec),
    restIn: restMin ? "min" : "s",
    withNext: e.withNext ?? false,
  };
}

export function newExercise(type: CardioType | null = null, u: DistUnit = "km"): ExerciseDraft {
  return {
    id: newEntryId("x"),
    name: "",
    type,
    ...DEFAULTS[type ? "cardio" : "lifting"],
    in: amountsOf(type, u)[0],
    weight: "",
    climb: "",
    pack: "",
    hard: "climb",
    restIn: "s",
    withNext: false,
  };
}

export const draftOf = (plan: WorkoutPlan): WorkoutDraft => ({
  exercises: plan.exercises.map((e) => exerciseDraft(e, plan)),
  unit: plan.unit,
  distUnit: plan.distUnit ?? "km",
});
/** One blank lift. */
export const blankDraft = (): WorkoutDraft => ({ exercises: [newExercise()], unit: "kg", distUnit: "km" });
/** Miles go with pounds. */
export const browserUnits = (): Pick<WorkoutDraft, "unit" | "distUnit"> => {
  const distUnit = readDistanceUnit();
  return { distUnit, unit: distUnit === "mi" ? "lb" : "kg" };
};

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

export function toWorkoutPlan({ exercises, unit, distUnit }: WorkoutDraft): WorkoutPlan {
  return {
    unit,
    distUnit,
    exercises: exercises.map((d, i) => {
      const base = {
        id: d.id,
        name: d.name.trim(),
        sets: clamp(num(d.sets) ?? 1, 1, 20),
        restSec: clamp((num(d.rest) ?? 0) * (d.restIn === "min" ? 60 : 1), 0, 900),
        ...(d.withNext && i < exercises.length - 1 ? { withNext: true } : {}),
      };
      const n = num(d.amount);
      if (d.type) {
        const own = d.in === "min" || d.in === "reps" || d.in === "sec" ? undefined : d.in;
        const c = draftToCardio(
          { dist: own ? d.amount : "", h: "", m: d.in === "min" ? d.amount : "", s: "", climb: d.climb, pack: d.pack },
          distUnit,
          unit,
          d.type,
          own
        );
        return {
          ...base,
          name: base.name || CARDIO_NAME[d.type],
          target: null,
          measure: "reps" as const,
          weight: null,
          type: d.type,
          distanceM: c.distanceM,
          ...(own ? { distIn: own } : {}),
          ...(c.timeSec ? { timeSec: c.timeSec } : {}),
          climbM: hasClimb(d.type) ? c.climbM : null,
          packKg: d.type === "hike" ? c.packKg : null,
        };
      }
      const weight = num(d.weight);
      return {
        ...base,
        target: n === undefined ? null : clamp(n * (d.in === "min" ? 60 : 1), 0, 3600),
        measure: d.in === "reps" ? ("reps" as const) : ("seconds" as const),
        weight: weight === undefined || weight <= 0 ? null : Math.min(weight, 2000),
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

/** A superset belongs to two places in the list, whoever moves into them. */
const moveExercise = (all: ExerciseDraft[], i: number, dir: -1 | 1) =>
  move(all, i, dir).map((x, k) => ({ ...x, withNext: all[k].withNext }));
const removeExercise = (all: ExerciseDraft[], i: number) =>
  all.flatMap((x, k) => (k === i ? [] : k === i - 1 ? [{ ...x, withNext: x.withNext && all[i].withNext }] : [x]));

/** A box with what it's measured in above it. With choices, that's a menu. */
function Box<T extends string>({
  name,
  pick,
  children,
}: {
  name: string;
  pick?: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string };
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <span className="relative flex h-7 items-center gap-0.5 whitespace-nowrap text-xs text-zinc-600 dark:text-zinc-400">
        {name}
        {pick && (
          <>
            <svg viewBox="0 0 12 12" aria-hidden className="h-2.5 w-2.5 shrink-0">
              <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <select
              aria-label={pick.label}
              value={pick.value}
              onChange={(e) => pick.onChange(e.target.value as T)}
              className="absolute inset-0 w-full cursor-pointer opacity-0"
            >
              {pick.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </>
        )}
      </span>
      {children}
    </div>
  );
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
  /** What the first one starts as. Null is lifting. Later ones follow the one before. */
  first?: CardioType | null;
}) {
  const { exercises, unit, distUnit } = draft;
  const set = (xs: ExerciseDraft[]) => onChange({ ...draft, exercises: xs });
  const patch = (i: number, p: Partial<ExerciseDraft>) => set(exercises.map((x, k) => (k === i ? { ...x, ...p } : x)));

  /** Until something is measured, the units are the ones this browser uses. */
  const units = (): Pick<WorkoutDraft, "unit" | "distUnit"> =>
    exercises.some((x) => x.type || x.weight) ? { unit, distUnit } : browserUnits();

  function pickType(i: number, t: CardioType | null) {
    const u = units();
    const from = DEFAULTS[exercises[i].type ? "cardio" : "lifting"];
    const to = DEFAULTS[t ? "cardio" : "lifting"];
    onChange({
      ...draft,
      ...u,
      exercises: exercises.map((x, k) =>
        k !== i
          ? x
          : {
              ...x,
              type: t,
              // What was typed stays; what was only suggested follows the type.
              sets: x.sets === from.sets ? to.sets : x.sets,
              rest: x.rest === from.rest && x.restIn === "s" ? to.rest : x.rest,
              ...(amountsOf(t, u.distUnit).includes(x.in) && Boolean(t) === Boolean(x.type)
                ? {}
                : { amount: to.amount, in: amountsOf(t, u.distUnit)[0] }),
            }
      ),
    });
  }
  function add() {
    const last = exercises.at(-1);
    const u = units();
    // The same again is the best guess: only the name and the weight are new.
    const next = last
      ? { ...newExercise(last.type, u.distUnit), sets: last.sets, amount: last.amount, in: last.in, hard: last.hard, rest: last.rest, restIn: last.restIn }
      : newExercise(first, u.distUnit);
    onChange({ ...draft, ...u, exercises: [...exercises, next] });
  }

  return (
    <div className="flex flex-col">
      {exercises.map((x, i) => {
        const linked = x.withNext && i < exercises.length - 1;
        const after = i > 0 && exercises[i - 1].withNext;
        const lift = x.type ? null : matchLift(x.name);
        const climbs = x.type !== null && hasClimb(x.type);
        const pack = x.type === "hike" && x.hard === "pack";
        const n = i + 1;
        const climbUnit = distUnit === "mi" ? "ft" : "m";
        return (
          <div key={x.id} className="flex flex-col">
            <div
              className={`flex flex-col gap-1 border p-2 ${after ? "rounded-t-none border-t-0" : "rounded-t-lg"} ${
                linked ? "rounded-b-none" : "rounded-b-lg"
              } ${linked || after ? "border-emerald-600 dark:border-emerald-500" : "border-zinc-200 dark:border-zinc-800"}`}
            >
              <div className="flex gap-1.5">
                <ExerciseName
                  value={x.name}
                  onChange={(name) => patch(i, { name })}
                  type={x.type}
                  placeholder={x.type ? CARDIO_NAME[x.type] : `Exercise ${n}`}
                  label={`Exercise ${n} name`}
                  className={`${field} px-2`}
                />
                <select
                  value={x.type ?? "lifting"}
                  onChange={(e) => pickType(i, e.target.value === "lifting" ? null : (e.target.value as CardioType))}
                  aria-label={`Exercise ${n} type`}
                  className={`${field} !w-auto shrink-0 px-1.5`}
                >
                  <option value="lifting">Lifting</option>
                  <option value="run">Run</option>
                  <option value="hike">Hike / walk</option>
                  <option value="bike">Ride</option>
                  <option value="swim">Swim</option>
                  <option value="ski">XC ski</option>
                </select>
              </div>
              <div className="flex items-end gap-1.5">
                <Box name="Sets">
                  <input
                    value={x.sets}
                    onChange={(e) => patch(i, { sets: e.target.value })}
                    inputMode="numeric"
                    maxLength={2}
                    aria-label={`Exercise ${n} sets`}
                    className={`${field} px-1 text-center`}
                  />
                </Box>
                <Box
                  name={AMOUNT[x.in].short}
                  pick={{
                    value: x.in,
                    options: amountsOf(x.type, distUnit).map((a) => ({ value: a, label: AMOUNT[a].long })),
                    onChange: (a) => patch(i, { in: a }),
                    label: `Exercise ${n}, count in`,
                  }}
                >
                  <input
                    value={x.amount}
                    onChange={(e) => patch(i, { amount: e.target.value })}
                    inputMode={x.in === "reps" ? "numeric" : "decimal"}
                    maxLength={6}
                    aria-label={`Exercise ${n} ${AMOUNT[x.in].long.toLowerCase()} each set`}
                    className={`${field} px-1 text-center`}
                  />
                </Box>
                {!x.type ? (
                  <Box
                    name={`${lift?.load === "body" ? "+ " : ""}${unit}${lift?.load === "each" ? " each" : ""}`}
                    pick={{
                      value: unit,
                      options: [
                        { value: "kg", label: "Kilograms" },
                        { value: "lb", label: "Pounds" },
                      ],
                      onChange: (u) => onChange({ ...draft, unit: u }),
                      label: "Weights in",
                    }}
                  >
                    <input
                      value={x.weight}
                      onChange={(e) => patch(i, { weight: e.target.value })}
                      inputMode="decimal"
                      maxLength={6}
                      placeholder="—"
                      aria-label={`Exercise ${n} weight in ${unit}`}
                      className={`${field} px-1 text-center`}
                    />
                  </Box>
                ) : climbs ? (
                  <Box
                    name={pack ? `${unit} pack` : `${climbUnit} up`}
                    pick={{
                      value: pack ? `pack-${unit}` : `climb-${distUnit}`,
                      options: [
                        { value: "climb-mi", label: "Feet of climb" },
                        { value: "climb-km", label: "Meters of climb" },
                        ...(x.type === "hike"
                          ? [
                              { value: "pack-lb", label: "Pounds in your pack" },
                              { value: "pack-kg", label: "Kilograms in your pack" },
                            ]
                          : []),
                      ],
                      onChange: (v) => {
                        const [hard, u] = v.split("-");
                        onChange({
                          ...draft,
                          ...(hard === "pack" ? { unit: u as WeightUnit } : { distUnit: u as DistUnit }),
                          exercises: exercises.map((y, k) => (k === i ? { ...y, hard: hard as "climb" | "pack" } : y)),
                        });
                      },
                      label: `Exercise ${n}, how hard in`,
                    }}
                  >
                    <input
                      value={pack ? x.pack : x.climb}
                      onChange={(e) => patch(i, pack ? { pack: e.target.value } : { climb: e.target.value })}
                      inputMode="decimal"
                      maxLength={6}
                      placeholder="—"
                      aria-label={`Exercise ${n} ${pack ? `pack in ${unit}` : `climb in ${climbUnit}`}`}
                      className={`${field} px-1 text-center`}
                    />
                  </Box>
                ) : (
                  // Nothing to fill in here for a pool or a ski track: rest stays where it always is.
                  <span className="min-w-0 flex-1" />
                )}
                <Box
                  name={x.restIn === "min" ? "Rest, min" : "Rest, s"}
                  pick={{
                    value: x.restIn,
                    options: [
                      { value: "s", label: "Seconds" },
                      { value: "min", label: "Minutes" },
                    ],
                    onChange: (r) => patch(i, { restIn: r }),
                    label: `Exercise ${n}, rest in`,
                  }}
                >
                  <input
                    value={linked ? "" : x.rest}
                    disabled={linked}
                    placeholder={linked ? "—" : ""}
                    onChange={(e) => patch(i, { rest: e.target.value })}
                    inputMode="decimal"
                    maxLength={4}
                    aria-label={`Exercise ${n} rest`}
                    className={`${field} px-1 text-center disabled:bg-zinc-100 dark:disabled:bg-zinc-950`}
                  />
                </Box>
                <span className="flex shrink-0">
                  <button type="button" onClick={() => set(moveExercise(exercises, i, -1))} disabled={i === 0} className={iconBtn} aria-label={`Move exercise ${n} up`}>
                    ↑
                  </button>
                  <button type="button" onClick={() => set(moveExercise(exercises, i, 1))} disabled={i === exercises.length - 1} className={iconBtn} aria-label={`Move exercise ${n} down`}>
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => set(removeExercise(exercises, i))}
                    disabled={exercises.length <= min}
                    className={iconBtn}
                    aria-label={`Remove exercise ${n}`}
                  >
                    ✕
                  </button>
                </span>
              </div>
              {x.type === "hike" && x.pack.trim() !== "" && (
                <p className="text-xs text-zinc-500">
                  {pack ? "Keep it under 40% of your body weight." : `With ${x.pack} ${unit} in your pack.`}
                  {pack && x.climb.trim() !== "" && ` And ${x.climb} ${climbUnit} up.`}
                </p>
              )}
            </div>
            {i < exercises.length - 1 && (
              <div className={`relative flex h-8 items-center justify-center ${linked ? "border-x border-emerald-600 dark:border-emerald-500" : ""}`}>
                <button
                  type="button"
                  aria-pressed={linked}
                  onClick={() => patch(i, { withNext: !x.withNext })}
                  title={linked ? "Do them one after the other instead" : "Do these two back and forth, and rest after both"}
                  className={`tap flex h-6 items-center gap-1 rounded-full px-3 text-xs font-medium ${
                    linked
                      ? "bg-emerald-700 text-white dark:bg-emerald-500 dark:text-zinc-950"
                      : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <svg viewBox="0 0 16 16" aria-hidden className="h-3 w-3">
                    <path d="M5 2v11M5 13l-2.5-2.5M5 13l2.5-2.5M11 14V3M11 3L8.5 5.5M11 3l2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {linked ? "Superset, rest after both" : "Superset"}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {exercises.length < 30 && (
        <button
          type="button"
          onClick={add}
          className={`min-h-11 self-center rounded-full border-2 border-emerald-700 px-6 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950 ${
            exercises.length ? "mt-3" : ""
          }`}
        >
          + Add exercise
        </button>
      )}
    </div>
  );
}
