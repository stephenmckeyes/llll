"use client";

// Writing a workout plan: what, how long, on which days, and its exercises, with the
// same editor a workout activity has. The level at the bottom follows along.

import { useMemo, useState } from "react";

import {
  ExerciseEditor,
  browserUnits,
  newExercise,
  toWorkoutPlan,
  type ExerciseDraft,
  type WorkoutDraft,
  draftOf,
} from "@/app/_components/exercise-editor";
import { Check } from "@/app/_components/check";
import { putWorkoutPlanOnCalendar, saveWorkoutPlan } from "@/app/actions/workout-plan";
import type { CardioType } from "@/lib/domain/cardio";
import { DAY_NAMES } from "@/lib/domain/plan-text";
import {
  BODY,
  KINDS,
  MAX_LENGTH,
  MAX_SESSIONS,
  kindOf,
  mondayOf,
  parseWorkoutPlan,
  scoreWorkouts,
  type Kind,
  type Session,
  type WorkoutPlan,
} from "@/lib/domain/workout-plan";
import { scrollToTop } from "@/lib/ui/scroll-to-top";

import { box, primary, quiet, secondary, useSave } from "./health-shared";

const NONE: Session[] = [];
const MINUTES: Record<Kind, number> = { easy: 30, hard: 30, strength: 45, balance: 15 };
/** What a new exercise starts as. Null is sets. */
const STARTS_AS: Record<Kind, CardioType | null> = { easy: "hike", hard: "run", strength: null, balance: null };
const newSession = (kind: Kind): Session => ({
  id: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
  kind,
  name: "",
  minutes: MINUTES[kind],
  body: "all",
  slot: null,
  time: null,
  notes: "",
  workout: null,
  days: [],
});
export const chip = (on: boolean) =>
  `min-h-11 rounded-lg border text-sm font-medium ${
    on
      ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
      : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900"
  }`;

export function WorkoutEditor({
  plan: saved,
  add = NONE,
  todayStr,
  onClose,
  onSaved = onClose,
}: {
  plan: WorkoutPlan | null;
  /** Workouts that come with it: pasted, or written in Add Activity. */
  add?: Session[];
  todayStr: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [sessions, setSessions] = useState<Session[]>(() => {
    const has = saved?.sessions ?? [];
    // First, so it's what they see: it still needs its days.
    return [...add.slice(0, MAX_SESSIONS - has.length), ...has];
  });
  const [grow, setGrow] = useState(saved?.grow ?? null);
  const [length, setLength] = useState(saved?.length ?? 7);
  const [rotation, setRotation] = useState(saved ? saved.length !== 7 : false);
  const [lengthStr, setLengthStr] = useState(String(saved && saved.length !== 7 ? saved.length : 4));
  const [start, setStart] = useState(saved && saved.length !== 7 ? saved.start : todayStr);
  const { save, pending, alert } = useSave();
  // The exercises as they're being typed, by workout. One set of units for the whole plan.
  const [exercises, setExercises] = useState<Record<string, ExerciseDraft[]>>(() =>
    Object.fromEntries(sessions.map((s) => [s.id, s.workout ? draftOf(s.workout).exercises : []]))
  );
  const [units, setUnits] = useState<Pick<WorkoutDraft, "unit" | "distUnit"> | null>(() => {
    const w = sessions.find((s) => s.workout)?.workout;
    return w ? { unit: w.unit, distUnit: w.distUnit ?? "km" } : null;
  });
  const unitsNow = units ?? { unit: "kg" as const, distUnit: "km" as const };
  const plan = useMemo(() => {
    const withExercises = sessions.map((s) => {
      // A set without a name says nothing.
      const list = (exercises[s.id] ?? []).filter((x) => x.type || x.name.trim());
      const u = units ?? { unit: "kg" as const, distUnit: "km" as const };
      return { ...s, workout: list.length ? toWorkoutPlan({ ...u, exercises: list }) : null };
    });
    return parseWorkoutPlan({ length, start: rotation ? start : mondayOf(todayStr), sessions: withExercises, grow: rotation ? null : grow });
  }, [length, rotation, start, sessions, exercises, units, todayStr, grow]);
  function addSession(kind: Kind) {
    const s = newSession(kind);
    setSessions((all) => [...all, s]);
    if (!units) setUnits(browserUnits());
    if (kind === "strength") setExercises((all) => ({ ...all, [s.id]: [newExercise()] }));
  }
  const level = plan && scoreWorkouts(plan).level;
  const noDays = sessions.some((s) => !s.days.some((d) => d < length));
  const set = (id: string, x: Partial<Session>) => setSessions((all) => all.map((s) => (s.id === id ? { ...s, ...x } : s)));
  const rotate = (n: string) => {
    setLengthStr(n);
    const v = Number(n);
    if (Number.isInteger(v) && v >= 2 && v <= MAX_LENGTH) setLength(v);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={!rotation} onClick={() => { setRotation(false); setLength(7); }} className={chip(!rotation)}>
          By the week
        </button>
        <button type="button" aria-pressed={rotation} onClick={() => { setRotation(true); rotate(lengthStr); }} className={chip(rotation)}>
          A rotation
        </button>
      </div>
      {rotation && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            Every
            <input
              inputMode="numeric"
              value={lengthStr}
              onChange={(e) => rotate(e.target.value)}
              onBlur={() => setLengthStr(String(length))}
              className={`${box} w-16 text-center`}
            />
            days
          </label>
          <label className="flex items-center gap-2">
            with day 1 on
            <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} className={box} />
          </label>
        </div>
      )}

      {sessions.map((s) => (
        <SessionCard
          key={s.id}
          s={s}
          length={length}
          workout={{ ...unitsNow, exercises: exercises[s.id] ?? [] }}
          onWorkout={(d) => {
            const first = !(exercises[s.id] ?? []).length;
            setExercises((all) => ({ ...all, [s.id]: d.exercises }));
            // Adding the first one here doesn't change what the others are in.
            if (!first || !units) setUnits({ unit: d.unit, distUnit: d.distUnit });
          }}
          onChange={(x) => set(s.id, x)}
          onRemove={() => setSessions((all) => all.filter((x) => x.id !== s.id))}
        />
      ))}

      {saved?.grow && !rotation && (
        <Check on={grow !== null} set={(on) => setGrow(on ? saved.grow : null)}>
          Adjust it as the weeks go by
        </Check>
      )}

      {sessions.length < MAX_SESSIONS && (
        <div className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              onClick={() => addSession(k.key)}
              className={`${secondary} flex items-center gap-3 py-2 text-left`}
            >
              <span aria-hidden className="text-xl">{k.emoji}</span>
              <span>
                + {k.name}
                {sessions.length === 0 && <span className="block text-xs font-normal text-zinc-500">{k.about}</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="sticky bottom-0 z-20 -mx-6 flex flex-wrap items-center justify-between gap-x-3 border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <p aria-live="polite" className="text-sm">
          {noDays ? (
            <span className="text-zinc-500">Pick days for each workout</span>
          ) : level !== null ? (
            <>
              Level <span className="text-lg font-semibold tabular-nums">{level}</span>
            </>
          ) : (
            <span className="text-zinc-500">Add a workout</span>
          )}
        </p>
        <span className="flex items-center gap-1">
          <button type="button" onClick={onClose} className={quiet}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !plan || noDays}
            onClick={() =>
              save(
                async () => {
                  const r = await saveWorkoutPlan(todayStr, plan!);
                  // A first plan goes straight on the calendar: that's where it gets done.
                  return saved || "error" in r ? r : putWorkoutPlanOnCalendar(todayStr);
                },
                () => {
                  onSaved();
                  scrollToTop();
                }
              )
            }
            className={primary}
          >
            {pending ? "Saving…" : saved ? "Save" : "Put it on my calendar"}
          </button>
        </span>
        {alert}
      </div>
    </div>
  );
}

export function SessionCard({
  s,
  length,
  workout,
  onWorkout,
  onChange,
  onRemove,
}: {
  s: Session;
  /** Days to choose from. 0 = its day is picked somewhere else. */
  length: number;
  workout: WorkoutDraft;
  onWorkout: (d: WorkoutDraft) => void;
  onChange: (x: Partial<Session>) => void;
  onRemove: () => void;
}) {
  const kind = kindOf(s.kind);
  const [minutes, setMinutes] = useState(String(s.minutes));
  return (
    <section aria-label={s.name || kind.name} className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex items-center gap-2">
        <span aria-hidden className="w-7 shrink-0 text-center text-xl">{kind.emoji}</span>
        <input
          aria-label="Name"
          placeholder={kind.name}
          maxLength={60}
          value={s.name}
          onChange={(e) => onChange({ name: e.target.value })}
          className={`${box} min-w-0 flex-1 font-medium placeholder:text-zinc-900 focus:placeholder:text-zinc-400 dark:placeholder:text-zinc-100`}
        />
        <button type="button" aria-label={`Remove ${s.name || kind.name}`} onClick={onRemove} className="min-h-11 min-w-11 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
          ✕
        </button>
      </div>
      {length > 0 && <div role="group" aria-label="Days" className="grid grid-cols-7 gap-1">
        {Array.from({ length }, (_, d) => {
          const on = s.days.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ days: on ? s.days.filter((x) => x !== d) : [...s.days, d].sort((a, b) => a - b) })}
              className={chip(on)}
            >
              {length === 7 ? DAY_NAMES[d] : d + 1}
            </button>
          );
        })}
      </div>}
      {s.kind === "strength" && (
        <div role="group" aria-label="What it trains" className="grid grid-cols-6 gap-1">
          {BODY.map((b, i) => (
            <button key={b.key} type="button" aria-pressed={s.body === b.key} onClick={() => onChange({ body: b.key })} className={`${chip(s.body === b.key)} ${i < 3 ? "col-span-2" : "col-span-3"}`}>
              {b.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            inputMode="numeric"
            aria-label="Minutes"
            value={minutes}
            onChange={(e) => {
              setMinutes(e.target.value);
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 5 && n <= 600) onChange({ minutes: n });
            }}
            onBlur={() => setMinutes(String(s.minutes))}
            className={`${box} w-16 text-center`}
          />
          minutes
        </label>
        <label className="flex items-center gap-2">
          at
          <input type="time" aria-label="Time, if it has one" value={s.time ?? ""} onChange={(e) => onChange({ time: e.target.value || null })} className={box} />
        </label>
      </div>
      <ExerciseEditor draft={workout} onChange={onWorkout} min={0} first={STARTS_AS[s.kind]} />
      <textarea
        aria-label="Notes"
        placeholder="Notes (optional)"
        rows={1}
        maxLength={1000}
        value={s.notes}
        onChange={(e) => onChange({ notes: e.target.value })}
        className={`${box} max-h-56 resize-none py-2 [field-sizing:content]`}
      />
    </section>
  );
}
