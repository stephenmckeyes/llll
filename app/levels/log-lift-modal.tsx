"use client";

// Log one set. Search finds an exercise by any of its names; a body weight move
// also asks for body weight, which stays private.

import { useState } from "react";

import { logLift } from "@/app/actions/strength";
import {
  bodyWeightOn,
  fromUnit,
  searchLifts,
  toUnit,
  type Area,
  type BodyWeight,
  type Lift,
  type LiftUnit,
} from "@/lib/domain/strength";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

import { box, primary, quiet, useSave } from "./health-shared";

const SHOWN = 6;

function Num({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
      {label}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder={placeholder}
        className={`${box} w-full`}
      />
    </label>
  );
}

export function LogLiftModal({
  lift: given,
  area,
  unit,
  weights,
  todayStr,
  onClose,
}: {
  lift?: Lift;
  area?: Area;
  unit: LiftUnit;
  weights: BodyWeight[];
  todayStr: string;
  onClose: () => void;
}) {
  useBodyScrollLock();
  const known = bodyWeightOn(weights, todayStr);
  const [lift, setLift] = useState<Lift | null>(given ?? null);
  const [q, setQ] = useState("");
  const [kg, setKg] = useState("");
  const [reps, setReps] = useState("");
  const [body, setBody] = useState(known === null ? "" : String(Math.round(toUnit(known, unit) * 10) / 10));
  const [date, setDate] = useState(todayStr);
  const [problem, setProblem] = useState<string | null>(null);
  const { save, pending, alert } = useSave();
  const found = searchLifts(q, area);

  function submit() {
    if (!lift) return;
    const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
    const [w, r, b] = [num(kg), num(reps), num(body)];
    if (r === null || !Number.isInteger(r) || r < 1) return setProblem("Add how many reps.");
    if (Number.isNaN(w) || (lift.load !== "body" && !w)) return setProblem("Add the weight.");
    if (Number.isNaN(b)) return setProblem("Check your body weight.");
    setProblem(null);
    save(
      () =>
        logLift({
          lift: lift.key,
          date,
          reps: r,
          kg: w === null ? null : fromUnit(w, unit),
          bodyKg: lift.load === "body" && b ? fromUnit(b, unit) : null,
        }),
      onClose
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Log a lift"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{lift ? lift.name : "Log a lift"}</h2>
          {lift && !given && (
            <button type="button" onClick={() => setLift(null)} className={quiet}>
              Change
            </button>
          )}
        </div>
        {!lift ? (
          <>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search exercises"
              aria-label="Search exercises"
              autoFocus
              className={`${box} w-full`}
            />
            {found.length === 0 ? (
              <p className="text-sm text-zinc-500">
                No level for that one yet. You can still log it in a workout.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
                {found.slice(0, SHOWN).map((l) => (
                  <li key={l.key}>
                    <button type="button" onClick={() => setLift(l)} className="min-h-11 w-full text-left text-sm">
                      {l.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <div className="flex gap-3">
              <Num
                label={
                  lift.load === "body" ? `Added weight (${unit})` : lift.load === "each" ? `Each hand (${unit})` : `Weight (${unit})`
                }
                value={kg}
                onChange={setKg}
                placeholder={lift.load === "body" ? "0" : undefined}
              />
              <Num label="Reps" value={reps} onChange={setReps} />
            </div>
            {lift.load === "body" && (
              <Num label={`Your body weight (${unit}), only you see it`} value={body} onChange={setBody} />
            )}
            <input
              type="date"
              value={date}
              max={todayStr}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Date"
              className={`${box} w-44`}
            />
          </>
        )}
        {problem && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {problem}
          </p>
        )}
        {alert}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={quiet}>
            Cancel
          </button>
          {lift && (
            <button type="button" onClick={submit} disabled={pending} className={primary}>
              {pending ? "Saving…" : "Save"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
