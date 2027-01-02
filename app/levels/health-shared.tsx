"use client";

// Shared by the Sleep and Nutrition pages: styles, saving, picking a night, and
// putting something from the page on the calendar.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { addHealthActivity, removeHealthActivity } from "@/app/actions/health";
import { lastDays, withPairs, type HealthActivity, type HealthKey, type LinkedActivity } from "@/lib/domain/health";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

export const box =
  "min-h-11 rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm";
export const primary =
  "min-h-11 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
export const secondary =
  "min-h-11 rounded-md border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
export const quiet = "min-h-11 px-2 text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50";
export const card = "flex flex-col gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800";
export const list =
  "flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800";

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
    <ul className={list}>
      {lastDays(todayStr, 7)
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

/** One tap puts it on the calendar as a normal activity, one takes it off. */
export function CalendarList({
  area,
  items,
  linked,
  todayStr,
}: {
  area: HealthKey;
  items: HealthActivity[];
  linked: LinkedActivity[];
  todayStr: string;
}) {
  const { save, pending, alert } = useSave();
  const [busy, setBusy] = useState<string | null>(null);
  const format = useTimeFormat();
  const rows = (some: HealthActivity[]) => (
      <ul className={list}>
        {some.map((a) => {
          const kinds = withPairs([a]).map((x) => x.kind);
          const all = linked.filter((c) => c.area === area && kinds.includes(c.kind));
          const on = all.length > 0;
          const name = a.title ?? a.name;
          return (
            <li key={a.kind} className="flex min-h-14 items-center justify-between gap-3 py-2 pl-4 pr-2 text-sm">
              <span className="min-w-0">
                <span className={a.fills ? "font-medium" : ""}>{name}</span>
                <span className="block text-zinc-600 dark:text-zinc-400">
                  {a.why ?? (a.time && `Daily at ${formatTime(a.time, format)}`)}
                </span>
              </span>
              <button
                type="button"
                aria-pressed={on}
                aria-label={on ? `Take off my calendar: ${name}` : `Add to my calendar: ${name}`}
                disabled={pending}
                onClick={() => {
                  setBusy(a.kind);
                  save(async () => {
                    if (!on) return addHealthActivity(area, a.kind, todayStr);
                    for (const c of all) {
                      const r = await removeHealthActivity(c.id);
                      if ("error" in r) return r;
                    }
                    return { ok: true };
                  });
                }}
                className={`min-h-11 min-w-20 shrink-0 rounded-md px-3 text-sm font-medium disabled:opacity-50 ${
                  on
                    ? "text-emerald-700 hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-900"
                    : "border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                {pending && busy === a.kind ? "…" : on ? "✓ Added" : "+ Add"}
              </button>
            </li>
          );
        })}
      </ul>
  );
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="font-medium">Keep track from my calendar</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Pick one. What you mark there fills in this page.</p>
      </div>
      {rows(items.filter((a) => a.fills))}
      <h2 className="pt-1 font-medium">Just reminders</h2>
      {rows(items.filter((a) => !a.fills))}
      {alert}
    </section>
  );
}
