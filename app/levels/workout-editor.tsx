"use client";

// Writing a workout plan: what, how long, on which days. The level at the bottom
// follows along.

import { useMemo, useState } from "react";

import { saveWorkoutPlan } from "@/app/actions/workout-plan";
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

import { box, primary, quiet, secondary, useSave } from "./health-shared";

const MINUTES: Record<Kind, number> = { easy: 30, hard: 30, strength: 45, balance: 15 };
const newSession = (kind: Kind): Session => ({
  id: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
  kind,
  name: "",
  minutes: MINUTES[kind],
  body: "all",
  time: null,
  notes: "",
  days: [],
});
const chip = (on: boolean) =>
  `min-h-11 rounded-lg border text-sm font-medium ${
    on
      ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
      : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900"
  }`;

export function WorkoutEditor({ plan: saved, todayStr, onClose }: { plan: WorkoutPlan | null; todayStr: string; onClose: () => void }) {
  const [sessions, setSessions] = useState<Session[]>(saved?.sessions ?? []);
  const [length, setLength] = useState(saved?.length ?? 7);
  const [rotation, setRotation] = useState(saved ? saved.length !== 7 : false);
  const [lengthStr, setLengthStr] = useState(String(saved && saved.length !== 7 ? saved.length : 4));
  const [start, setStart] = useState(saved && saved.length !== 7 ? saved.start : todayStr);
  const { save, pending, alert } = useSave();
  const plan = useMemo(
    () => parseWorkoutPlan({ length, start: rotation ? start : mondayOf(todayStr), sessions }),
    [length, rotation, start, sessions, todayStr]
  );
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
        <SessionCard key={s.id} s={s} length={length} onChange={(x) => set(s.id, x)} onRemove={() => setSessions((all) => all.filter((x) => x.id !== s.id))} />
      ))}

      {sessions.length < MAX_SESSIONS && (
        <div className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              onClick={() => setSessions((all) => [...all, newSession(k.key)])}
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
                () => saveWorkoutPlan(todayStr, plan!),
                () => {
                  onClose();
                  window.scrollTo({ top: 0 });
                }
              )
            }
            className={primary}
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </span>
        {alert}
      </div>
    </div>
  );
}

function SessionCard({ s, length, onChange, onRemove }: { s: Session; length: number; onChange: (x: Partial<Session>) => void; onRemove: () => void }) {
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
      <div role="group" aria-label="Days" className="grid grid-cols-7 gap-1">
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
      </div>
      {s.kind === "strength" && (
        <div role="group" aria-label="What it trains" className="grid grid-cols-3 gap-1">
          {BODY.map((b) => (
            <button key={b.key} type="button" aria-pressed={s.body === b.key} onClick={() => onChange({ body: b.key })} className={chip(s.body === b.key)}>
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
      <textarea
        aria-label="What to do"
        placeholder={s.kind === "strength" ? "What to do: bench 3x5, rows 3x8…" : "What to do (optional)"}
        rows={2}
        maxLength={1000}
        value={s.notes}
        onChange={(e) => onChange({ notes: e.target.value })}
        className={`${box} py-2`}
      />
    </section>
  );
}
