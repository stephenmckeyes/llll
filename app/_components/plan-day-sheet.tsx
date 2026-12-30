"use client";

// "Plan": give today's or tomorrow's things a time each, and a place if that
// helps, or push them off.

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { missInstance } from "@/app/actions/activities";
import { planDay } from "@/app/actions/plan";
import { bounds, endAfter, timesOn } from "@/lib/domain/day-hours";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import type { DayInstance } from "./day-list";

type Choice = { inst: DayInstance; day: string; start: string; minutes: number; place: string; off: boolean };

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 480];

export function PlanDaySheet({
  day,
  days,
  onDay,
  instances,
  onClose,
}: {
  day: string;
  /** The days to pick from: today, tomorrow, and the one being looked at. */
  days: Array<{ day: string; label: string }>;
  onDay: (day: string) => void;
  /** Everything still to do that day, in order. */
  instances: DayInstance[];
  onClose: () => void;
}) {
  const router = useRouter();
  const timeFormat = useTimeFormat();
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Kept across days, so nothing is lost going back and forth before saving.
  const [changed, setChanged] = useState<ReadonlyMap<string, Choice>>(new Map());
  useBodyScrollLock();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // What still needs a time comes first; the rest is there to plan around.
  const has = (inst: DayInstance) => (timesOn(inst, day).length > 0 ? 1 : 0);
  const rows = [...instances].sort((a, b) => has(a) - has(b));

  const usual = (inst: DayInstance): Choice => {
    const slot = timesOn(inst, day)[0];
    const [from, to] = slot ? bounds(slot) : [0, 30];
    return {
      inst,
      day,
      start: slot?.start ?? "",
      minutes: to - from,
      place: inst.overridePlace ?? inst.activity.place ?? "",
      off: false,
    };
  };
  const keyOf = (inst: DayInstance) => `${day} ${inst.id}`;
  const set = (inst: DayInstance, patch: Partial<Choice>) =>
    setChanged((prev) =>
      new Map(prev).set(keyOf(inst), { ...(prev.get(keyOf(inst)) ?? usual(inst)), ...patch })
    );

  function save() {
    setError(null);
    startSaving(async () => {
      const all = [...changed.values()];
      for (const d of new Set(all.map((c) => c.day))) {
        const items = all
          .filter((c) => c.day === d && !c.off)
          .map((c) => ({
            id: c.inst.id,
            start: c.start || null,
            end: c.start ? endAfter(c.start, c.minutes) : null,
            // Only a place that isn't the usual one belongs to this day.
            place: c.start ? (c.place.trim() === (c.inst.activity.place ?? "") ? null : c.place.trim()) : undefined,
          }));
        if (items.length === 0) continue;
        const r = await planDay({ day: d, items });
        if ("error" in r) return setError(r.error);
      }
      for (const c of all) if (c.off) await missInstance(c.inst.id);
      if (changed.size > 0) router.refresh();
      onClose();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-day-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="plan-day-title" className="text-xl font-semibold tracking-tight">
            Plan
          </h2>
          <div className="my-2 flex gap-1.5">
            {days.map((d) => (
              <button
                key={d.day}
                type="button"
                aria-pressed={d.day === day}
                onClick={() => onDay(d.day)}
                className={`min-h-10 flex-1 touch-manipulation rounded-md border text-sm font-medium ${
                  d.day === day
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Pick a time for what matters. Leave the rest blank.
          </p>
        </div>

        <ul className="flex-1 divide-y divide-zinc-200 overflow-y-auto px-5 dark:divide-zinc-800">
          {rows.length === 0 && (
            <li className="py-6 text-sm text-zinc-600 dark:text-zinc-400">Nothing left to plan.</li>
          )}
          {rows.map((inst) => {
            const name = inst.overrideName ?? inst.activity.name;
            const slots = timesOn(inst, day);
            // Things that happen by themselves, and things with several set times, stay put.
            if (slots.length > 1 || (slots.length === 1 && inst.activity.completion_mode === "auto")) {
              return (
                <li key={inst.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0 break-words font-medium">{name}</span>
                  <span className="shrink-0 text-zinc-600 dark:text-zinc-400">
                    {slots.map((s) => formatTimeRange(s.start, s.end, timeFormat)).join(", ")}
                  </span>
                </li>
              );
            }
            const c = changed.get(keyOf(inst)) ?? usual(inst);
            const lengths = LENGTHS.includes(c.minutes)
              ? LENGTHS
              : [...LENGTHS, c.minutes].sort((a, b) => a - b);
            return (
              <li key={inst.id} className="flex flex-col gap-2 py-3">
                <span className={`break-words font-medium ${c.off ? "text-zinc-500 line-through" : ""}`}>
                  {name}
                </span>
                <div className="flex items-center gap-2">
                  {!c.off && (
                    <>
                      <input
                        type="time"
                        aria-label={`Time for ${name}`}
                        value={c.start}
                        onChange={(e) => set(inst, { start: e.target.value })}
                        className="min-h-11 rounded-md border border-zinc-300 bg-white px-2 text-base dark:border-zinc-700 dark:bg-zinc-900"
                      />
                      {c.start && (
                        <select
                          aria-label={`How long for ${name}`}
                          value={c.minutes}
                          onChange={(e) => set(inst, { minutes: Number(e.target.value) })}
                          className="min-h-11 rounded-md border border-zinc-300 bg-white px-2 text-base dark:border-zinc-700 dark:bg-zinc-900"
                        >
                          {lengths.map((m) => (
                            <option key={m} value={m}>
                              {m < 60 ? `${m} min` : `${m / 60 === Math.floor(m / 60) ? m / 60 : (m / 60).toFixed(1)} h`}
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                  {/* "3 times a week" has the whole week: leaving it blank is enough. */}
                  {inst.activity.rhythm.type !== "frequency" && (
                    <button
                      type="button"
                      aria-pressed={c.off}
                      onClick={() => set(inst, { off: !c.off })}
                      className="ml-auto min-h-11 shrink-0 touch-manipulation rounded-md border border-zinc-300 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      {c.off ? "Put it back" : days[0]?.day === day ? "Not today" : "Not this day"}
                    </button>
                  )}
                </div>
                {c.start && !c.off && (c.place || changed.has(keyOf(inst))) && (
                  <input
                    type="text"
                    aria-label={`Where for ${name}`}
                    placeholder="Where (optional, only you see it)"
                    maxLength={120}
                    value={c.place}
                    onChange={(e) => set(inst, { place: e.target.value })}
                    className="min-h-11 w-full rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
                  />
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-md border border-zinc-300 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="min-h-11 flex-1 rounded-md bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
