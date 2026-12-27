"use client";

// Shared by the Sleep and Nutrition pages: saving, picking a day of the last
// week, and the one change being tried.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { closeHealthChange, startHealthChange } from "@/app/actions/health";
import { changeName, lastWeek, type Change, type HealthKey, type OpenChange } from "@/lib/domain/health";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

export const box =
  "min-h-11 rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm";
export const primary =
  "min-h-11 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
export const quiet = "min-h-11 px-2 text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50";
export const card = "flex flex-col gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800";

export const dayName = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (fn: () => Promise<{ ok: true } | { error: string }>, done?: () => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      else {
        done?.();
        router.refresh();
      }
    });
  };
  const alert = error && (
    <p role="alert" className="w-full text-sm text-red-600 dark:text-red-400">
      {error}
    </p>
  );
  return { save, pending, alert };
}

/** The last 7 days with what's logged; tap one to fill it in or fix it. */
export function DayList({
  todayStr,
  day,
  onPick,
  valueOf,
}: {
  todayStr: string;
  day: string;
  onPick: (d: string) => void;
  valueOf: (d: string) => string | null;
}) {
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {lastWeek(todayStr)
        .reverse()
        .map((d) => (
          <li key={d}>
            <button
              type="button"
              aria-pressed={d === day}
              onClick={() => onPick(d)}
              className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900 ${
                d === day ? "bg-zinc-100 dark:bg-zinc-900" : ""
              }`}
            >
              <span className="font-medium">{dayName(d)}</span>
              <span className="text-right tabular-nums text-zinc-500">{valueOf(d) ?? "Add"}</span>
            </button>
          </li>
        ))}
    </ul>
  );
}

/** What to try next, what's being tried, or how it went. */
export function ChangeCard({
  area,
  open,
  options,
  todayStr,
  result,
}: {
  area: HealthKey;
  open: OpenChange | undefined;
  options: Change[];
  todayStr: string;
  result: React.ReactNode;
}) {
  const { save, pending, alert } = useSave();
  const [n, setN] = useState(0);
  const format = useTimeFormat();

  if (open) {
    const over = todayStr > open.end_day;
    return (
      <section className={card}>
        <h2 className="font-medium">{over ? "How it went" : "You’re trying"}</h2>
        <p className="text-sm">{changeName(area, open.kind)}</p>
        {over ? result : <p className="text-sm text-zinc-500">On your calendar until {dayName(open.end_day)}.</p>}
        <button
          type="button"
          disabled={pending}
          onClick={() => save(() => closeHealthChange(open.id))}
          className={over ? `${primary} self-start` : `${quiet} -ml-2 self-start`}
        >
          {over ? "Done" : "Stop"}
        </button>
        {alert}
      </section>
    );
  }
  const c = options[n % Math.max(options.length, 1)];
  if (!c) return null;
  return (
    <section className={card}>
      <h2 className="font-medium">One change to try</h2>
      <p>
        {c.name}
        {c.time ? ` (${formatTime(c.time, format)})` : ""}
        <span className="mt-1 block text-sm text-zinc-500">{c.why}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => save(() => startHealthChange(area, c.kind, todayStr))}
          className={primary}
        >
          {pending ? "Adding…" : "Try it for two weeks"}
        </button>
        {options.length > 1 && (
          <button type="button" disabled={pending} onClick={() => setN((x) => x + 1)} className={quiet}>
            Something else
          </button>
        )}
      </div>
      {alert}
    </section>
  );
}
