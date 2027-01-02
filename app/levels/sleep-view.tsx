"use client";

// Sleep: a bedtime and wake time to aim for, a check-in each morning (tapping how
// long it took to fall asleep saves it), and nights on target out of the last 14.

import { useState } from "react";

import { saveNight, setSleepTarget, type HealthData } from "@/app/actions/health";
import { minutesBetween } from "@/lib/domain/health";
import {
  FALL_ASLEEP,
  SLEEP_GOAL_MIN,
  formatSleep,
  minutesAsleep,
  sleepActivities,
  sleepStatus,
  type SleepLog,
  type SleepTarget,
} from "@/lib/domain/sleep";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { scrollToTop } from "@/lib/ui/scroll-to-top";

import { LevelTitle } from "./coach-link";
import { DayDots } from "./day-dots";
import { CalendarList, DayList, box, card, dayName, primary, quiet, useSave } from "./health-shared";

export function SleepView({ data, todayStr }: { data: HealthData; todayStr: string }) {
  const { target, logs } = data;
  const [day, setDay] = useState(todayStr);
  const [changing, setChanging] = useState(false);
  const format = useTimeFormat();
  const s = sleepStatus(logs, target, todayStr);
  const byDay = new Map(logs.map((l) => [l.day, l]));
  const log = byDay.get(day);
  const clock = (t: string) => formatTime(t, format);
  return (
    <div className="flex flex-col gap-6">
      <LevelTitle levelKey="sleep" emoji="😴" name="Sleep" />
      {s && s.onTarget !== null && s.nights > 0 && (
        <section className="flex flex-col gap-2.5">
          <p className="text-lg">
            <span className="text-3xl font-semibold tabular-nums">{s.onTarget}</span> of {s.nights} night
            {s.nights === 1 ? "" : "s"} on target
          </p>
          <DayDots days={s.days} />
        </section>
      )}
      {!target || changing ? (
        <TargetForm target={target} onDone={() => setChanging(false)} cancel={target ? () => setChanging(false) : undefined} />
      ) : (
        <p className="-my-2 flex flex-wrap items-center justify-between gap-x-3 text-sm">
          <span>
            In bed by {clock(target.bed)}, up at {clock(target.wake)}
          </span>
          <button type="button" onClick={() => setChanging(true)} className={`${quiet} -mr-2`}>
            Change
          </button>
        </p>
      )}
      {target && (
        <section className={card}>
          <h2 className="font-medium">{day === todayStr ? "Last night" : `Night before ${dayName(day)}`}</h2>
          <NightForm key={`${day}:${log?.bed}:${log?.awake}:${log?.fall_asleep_min}`} day={day} log={log} target={target} />
        </section>
      )}
      {s && (
        <ul className="flex flex-col gap-2 text-sm">
          {s.facts.map((f) => (
            <li key={f.key} className="flex items-start gap-3">
              <span aria-hidden className={`w-4 shrink-0 ${f.ok ? "text-emerald-600 dark:text-emerald-500" : "text-zinc-400"}`}>
                {f.ok ? "✓" : "○"}
              </span>
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
      )}
      {target && <CalendarList area="sleep" items={sleepActivities(target)} linked={data.linked} todayStr={todayStr} />}
      {target && (
        <DayList
          todayStr={todayStr}
          day={day}
          onPick={(d) => {
            setDay(d);
            scrollToTop("smooth");
          }}
          valueOf={(d) => {
            const l = byDay.get(d);
            if (l?.tapped) return sayTapped(l.tapped);
            const min = l ? minutesAsleep(l) : null;
            return min === null ? null : `${clock(l!.bed ?? l!.asleep!)} – ${clock(l!.awake!)} · ${formatSleep(min)}`;
          }}
        />
      )}
      <p className="text-xs text-zinc-500">
        Trouble sleeping three or more nights a week for months, or loud snoring with gasping, is worth seeing a doctor
        about.
      </p>
    </div>
  );
}

/** A night that was only marked on the calendar. */
const sayTapped = ({ bed, up }: NonNullable<SleepLog["tapped"]>) =>
  bed && up ? "On time" : bed ? (up === null ? "In bed on time" : "In bed on time, up late") : up ? (bed === null ? "Up on time" : "Up on time, in bed late") : "Not on time";

function TargetForm({ target, onDone, cancel }: { target: SleepTarget | null; onDone: () => void; cancel?: () => void }) {
  const [bed, setBed] = useState(target?.bed ?? "22:30");
  const [wake, setWake] = useState(target?.wake ?? "06:30");
  const { save, pending, alert } = useSave();
  const inBed = bed && wake ? minutesBetween(bed, wake) : 0;
  return (
    <section className={card}>
      <h2 className="font-medium">Your bedtime and wake time</h2>
      <div className="flex flex-wrap gap-3">
        <Time label="In bed by" value={bed} onChange={setBed} />
        <Time label="Up at" value={wake} onChange={setWake} />
      </div>
      {inBed > 0 && (
        <p className="text-sm text-zinc-500">
          {formatSleep(inBed)} in bed.
          {inBed < SLEEP_GOAL_MIN + 15 && " Adults need 7 or more hours asleep, plus time to fall asleep."}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={pending || !bed || !wake}
          onClick={() => save(() => setSleepTarget({ bed, wake }), onDone)}
          className={primary}
        >
          {pending ? "Saving…" : "Save"}
        </button>
        {cancel && (
          <button type="button" onClick={cancel} className={quiet}>
            Cancel
          </button>
        )}
      </div>
      {alert}
    </section>
  );
}

function Time({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-zinc-500">
      {label}
      <input type="time" value={value} onChange={(e) => onChange(e.target.value)} className={`${box} text-zinc-900 dark:text-zinc-50`} />
    </label>
  );
}

/** Starts from the target, so an on-time night is one tap. */
function NightForm({ day, log, target }: { day: string; log?: SleepLog; target: SleepTarget }) {
  const [bed, setBed] = useState(log?.bed ?? log?.asleep ?? target.bed);
  const [awake, setAwake] = useState(log?.awake ?? target.wake);
  const [fall, setFall] = useState(log?.fall_asleep_min ?? null);
  const { save, pending, alert } = useSave();
  const saved = !!log?.awake;
  const changed = saved && fall !== null && (bed !== (log.bed ?? log.asleep) || awake !== log.awake);
  const store = (min: number) => save(() => saveNight(day, { bed, awake, fallAsleepMin: min }));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Time label="Went to bed" value={bed} onChange={setBed} />
        <Time label="Got up" value={awake} onChange={setAwake} />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-zinc-500">Minutes to fall asleep? Tap to save.</legend>
        <div className="flex max-w-sm gap-1.5">
          {FALL_ASLEEP.map((x) => (
            <button
              key={x.min}
              type="button"
              aria-pressed={fall === x.min}
              disabled={pending}
              onClick={() => {
                setFall(x.min);
                store(x.min);
              }}
              className={`min-h-11 flex-1 whitespace-nowrap rounded-md border px-1 text-sm font-medium disabled:opacity-60 ${
                fall === x.min
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              {x.label}
            </button>
          ))}
        </div>
      </fieldset>
      {saved && (
        <div className="flex items-center gap-2">
          {changed && (
            <button type="button" disabled={pending} onClick={() => store(fall)} className={primary}>
              {pending ? "Saving…" : "Save times"}
            </button>
          )}
          {log.calendar ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">From your calendar. Changes here win.</p>
          ) : (
            <button type="button" disabled={pending} onClick={() => save(() => saveNight(day, null))} className={`${quiet} -ml-2`}>
              Remove
            </button>
          )}
        </div>
      )}
      {alert}
    </div>
  );
}
