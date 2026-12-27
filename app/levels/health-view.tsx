"use client";

// Sleep or Nutrition: the week's status, one thing to work on, and the log. Tap
// a day to fill it in or fix it.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveNight, saveServings } from "@/app/actions/health";
import { formatSleep, healthFor, healthStatus, lastWeek, minutesAsleep, type HealthKey, type HealthLog } from "@/lib/domain/health";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import { WeekDots } from "./week-dots";

const box =
  "min-h-11 rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm";
const step =
  "h-11 w-11 rounded-md border border-zinc-300 text-lg hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

const dayName = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export function HealthView({ healthKey, logs, todayStr }: { healthKey: HealthKey; logs: HealthLog[]; todayStr: string }) {
  const [day, setDay] = useState(todayStr);
  const timeFormat = useTimeFormat();
  const item = healthFor(healthKey)!;
  const s = healthStatus(healthKey, logs, todayStr);
  const byDay = new Map(logs.map((l) => [l.day, l]));
  // A new night starts from the last one logged.
  const lastNight = logs.filter((l) => l.asleep).sort((a, b) => b.day.localeCompare(a.day))[0];
  const log = byDay.get(day);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">
        <span aria-hidden>{item.emoji}</span> {item.name}
      </h1>
      {s && (
        <section className="flex flex-col gap-2">
          <p className="text-lg font-medium">{s.headline}</p>
          <WeekDots days={s.days} />
          {s.details.map((d) => (
            <p key={d} className="text-sm text-zinc-600 dark:text-zinc-400">
              {d}
            </p>
          ))}
          {s.next && (
            <p className="text-sm">
              <span className="font-medium">Next:</span> {s.next}
            </p>
          )}
        </section>
      )}
      <section className="flex flex-col gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-medium">
          {healthKey === "sleep"
            ? day === todayStr
              ? "Last night"
              : `Night before ${dayName(day)}`
            : day === todayStr
              ? "Today"
              : dayName(day)}
        </h2>
        {healthKey === "sleep" ? (
          <NightForm
            key={`${day}:${log?.asleep}:${log?.awake}`}
            day={day}
            log={log}
            asleep={log?.asleep ?? lastNight?.asleep ?? ""}
            awake={log?.awake ?? lastNight?.awake ?? ""}
          />
        ) : (
          <ServingsForm key={day} day={day} servings={log?.servings ?? null} />
        )}
      </section>
      <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {lastWeek(todayStr)
          .reverse()
          .map((d) => {
            const l = byDay.get(d);
            const min = l ? minutesAsleep(l) : null;
            const value =
              healthKey === "sleep"
                ? min !== null && `${formatSleep(min)} · ${formatTime(l!.asleep!, timeFormat)} – ${formatTime(l!.awake!, timeFormat)}`
                : l?.servings != null && `${l.servings} serving${l.servings === 1 ? "" : "s"}`;
            return (
              <li key={d}>
                <button
                  type="button"
                  aria-pressed={d === day}
                  onClick={() => setDay(d)}
                  className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900 ${
                    d === day ? "bg-zinc-100 dark:bg-zinc-900" : ""
                  }`}
                >
                  <span className="font-medium">{dayName(d)}</span>
                  <span className="text-right tabular-nums text-zinc-500">{value || "Add"}</span>
                </button>
              </li>
            );
          })}
      </ul>
    </div>
  );
}

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (fn: () => Promise<{ ok: true } | { error: string }>, undo?: () => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if ("error" in r) {
        setError(r.error);
        undo?.();
      } else router.refresh();
    });
  };
  const alert = error && (
    <p role="alert" className="w-full text-sm text-red-600 dark:text-red-400">
      {error}
    </p>
  );
  return { save, pending, alert };
}

function NightForm({ day, log, ...initial }: { day: string; log?: HealthLog; asleep: string; awake: string }) {
  const [asleep, setAsleep] = useState(initial.asleep);
  const [awake, setAwake] = useState(initial.awake);
  const { save, pending, alert } = useSave();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Fell asleep
        <input type="time" value={asleep} onChange={(e) => setAsleep(e.target.value)} className={box} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Woke up
        <input type="time" value={awake} onChange={(e) => setAwake(e.target.value)} className={box} />
      </label>
      <button
        type="button"
        disabled={pending}
        onClick={() => save(() => saveNight(day, asleep, awake))}
        className="min-h-11 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      {log?.asleep && (
        <button
          type="button"
          disabled={pending}
          onClick={() => save(() => saveNight(day, null, null))}
          className="min-h-11 px-2 text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          Remove
        </button>
      )}
      {alert}
    </div>
  );
}

function ServingsForm({ day, servings }: { day: string; servings: number | null }) {
  const [n, setN] = useState(servings);
  const { save, pending, alert } = useSave();
  const set = (next: number | null) => {
    const before = n;
    setN(next);
    save(() => saveServings(day, next), () => setN(before));
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-label="One fewer"
        disabled={pending || !n}
        onClick={() => set((n ?? 0) - 1)}
        className={step}
      >
        −
      </button>
      <span aria-live="polite" className="w-8 text-center text-2xl font-semibold tabular-nums">
        {n ?? "–"}
      </span>
      <button
        type="button"
        aria-label="One more"
        disabled={pending || n === 30}
        onClick={() => set((n ?? 0) + 1)}
        className={step}
      >
        +
      </button>
      {n === null ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => set(0)}
          className="min-h-11 px-2 text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          None
        </button>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => set(null)}
          className="min-h-11 px-2 text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          Clear
        </button>
      )}
      <p className="w-full text-sm text-zinc-500">
        Servings of fruit and vegetables. One is about a handful (80 g); potatoes don&rsquo;t count.
      </p>
      {alert}
    </div>
  );
}
