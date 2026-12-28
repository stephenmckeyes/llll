"use client";

// Sleep: a check-in each morning (times start from the last night; tapping how
// rested you feel saves it), three measures against the ideal, one change to try.

import { useState } from "react";

import { saveNight, type HealthData } from "@/app/actions/health";
import {
  MIN_NIGHTS,
  formatSleep,
  lastWeek,
  minutesAsleep,
  sleepBeforeAfter,
  sleepChanges,
  sleepStatus,
  type HealthLog,
} from "@/lib/domain/health";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import { CoachLink } from "./coach-link";
import { ChangeCard, DayList, box, card, dayName, primary, quiet, useSave } from "./health-shared";
import { WeekDots } from "./week-dots";

export function SleepView({ data, todayStr }: { data: HealthData; todayStr: string }) {
  const [day, setDay] = useState(todayStr);
  const format = useTimeFormat();
  const s = sleepStatus(data.logs, lastWeek(todayStr));
  const byDay = new Map(data.logs.map((l) => [l.day, l]));
  // A new night starts from the last one logged.
  const last = data.logs.filter((l) => l.asleep).sort((a, b) => b.day.localeCompare(a.day))[0];
  const log = byDay.get(day);
  const open = data.changes.find((c) => c.area === "sleep");
  const ba = open ? sleepBeforeAfter(data.logs, open) : null;
  const options = sleepChanges(data.logs, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">
        <span aria-hidden>😴</span> Sleep
      </h1>
      <section className={card}>
        <h2 className="font-medium">{day === todayStr ? "Last night" : `Night before ${dayName(day)}`}</h2>
        <NightForm key={`${day}:${log?.asleep}:${log?.awake}:${log?.rested}`} day={day} log={log} last={last} />
      </section>
      <CoachLink levelKey="sleep" />
      {s && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-zinc-500">Last 7 days</h2>
          <WeekDots days={s.days} />
          <dl className="flex flex-col gap-2">
            {s.measures.map((m) => (
              <div key={m.key} className="flex items-start gap-3">
                <span aria-hidden className={`w-4 shrink-0 ${m.met ? "text-emerald-600 dark:text-emerald-500" : "text-zinc-400"}`}>
                  {m.met ? "✓" : "○"}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <dt className="font-medium">
                    {m.name}
                    <span className="sr-only">{m.met ? ": on target" : ": short of the ideal"}</span>
                  </dt>
                  <dd className="text-zinc-600 dark:text-zinc-400">
                    {m.yours}
                    <span className="text-zinc-500"> · ideal: {m.ideal.toLowerCase()}</span>
                  </dd>
                </div>
              </div>
            ))}
          </dl>
          {s.nights < MIN_NIGHTS && !open && (
            <p className="text-sm text-zinc-500">
              Log {MIN_NIGHTS - s.nights} more night{MIN_NIGHTS - s.nights === 1 ? "" : "s"} for a suggestion.
            </p>
          )}
        </section>
      )}
      <ChangeCard
        area="sleep"
        open={open}
        options={options}
        todayStr={todayStr}
        result={
          ba ? (
            <p className="text-sm">
              Sleep: {formatSleep(ba.before.averageMin)} → {formatSleep(ba.after.averageMin)} a night
              {ba.before.averageRested !== null && ba.after.averageRested !== null && (
                <span className="block">
                  Rested: {ba.before.averageRested.toFixed(1)} → {ba.after.averageRested.toFixed(1)} of 5
                </span>
              )}
            </p>
          ) : (
            <p className="text-sm text-zinc-500">Not enough nights logged to compare.</p>
          )
        }
      />
      <DayList
        todayStr={todayStr}
        day={day}
        onPick={(d) => {
          setDay(d);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        valueOf={(d) => {
          const l = byDay.get(d);
          const min = l ? minutesAsleep(l) : null;
          return min === null
            ? null
            : `${formatSleep(min)} · ${formatTime(l!.asleep!, format)} – ${formatTime(l!.awake!, format)}`;
        }}
      />
      <p className="text-xs text-zinc-500">
        Trouble sleeping three or more nights a week for months, or loud snoring with gasping, is worth seeing a doctor
        about.
      </p>
    </div>
  );
}

function NightForm({ day, log, last }: { day: string; log?: HealthLog; last?: HealthLog }) {
  const [asleep, setAsleep] = useState(log?.asleep ?? last?.asleep ?? "");
  const [awake, setAwake] = useState(log?.awake ?? last?.awake ?? "");
  const [rested, setRested] = useState(log?.rested ?? null);
  const { save, pending, alert } = useSave();
  const saved = !!log?.asleep;
  const changed = saved && (asleep !== log.asleep || awake !== log.awake);
  const store = (r: number | null) => save(() => saveNight(day, asleep, awake, r));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Fell asleep
          <input type="time" value={asleep} onChange={(e) => setAsleep(e.target.value)} className={box} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Woke up
          <input type="time" value={awake} onChange={(e) => setAwake(e.target.value)} className={box} />
        </label>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-zinc-500">How rested? Tap to save.</legend>
        <div className="flex max-w-sm gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={rested === n}
              disabled={pending}
              onClick={() => {
                setRested(n);
                store(n);
              }}
              className={`min-h-11 flex-1 rounded-md border text-sm font-medium disabled:opacity-60 ${
                rested === n
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="flex max-w-sm justify-between text-xs text-zinc-500">
          <span>Exhausted</span>
          <span>Fully rested</span>
        </div>
      </fieldset>
      {saved && (
        <div className="flex items-center gap-2">
          {changed && (
            <button type="button" disabled={pending} onClick={() => store(rested)} className={primary}>
              {pending ? "Saving…" : "Save times"}
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => save(() => saveNight(day, null, null, null))}
            className={`${quiet} -ml-2`}
          >
            Remove
          </button>
        </div>
      )}
      {alert}
    </div>
  );
}
