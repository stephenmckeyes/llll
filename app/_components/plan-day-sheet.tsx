"use client";

// "Set times": give the day's things a time each, or push them off. Opened from
// the Hours view, and once each morning if that's turned on in Settings.

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { missInstance } from "@/app/actions/activities";
import { planDay } from "@/app/actions/plan";
import { bounds, endAfter, timesOn } from "@/lib/domain/day-hours";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import type { DayInstance } from "./day-list";

type Choice = { start: string; minutes: number; off: boolean };

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 480];

export function PlanDaySheet({
  day,
  title,
  instances,
  onClose,
}: {
  day: string;
  title: string;
  /** Everything still to do that day, in order. */
  instances: DayInstance[];
  onClose: () => void;
}) {
  const router = useRouter();
  const timeFormat = useTimeFormat();
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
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
    if (!slot) return { start: "", minutes: 30, off: false };
    const [from, to] = bounds(slot);
    return { start: slot.start, minutes: to - from, off: false };
  };
  const set = (inst: DayInstance, patch: Partial<Choice>) =>
    setChanged((prev) => new Map(prev).set(inst.id, { ...(prev.get(inst.id) ?? usual(inst)), ...patch }));

  function save() {
    setError(null);
    startSaving(async () => {
      const items = [...changed]
        .filter(([, c]) => !c.off)
        .map(([id, c]) => ({
          id,
          start: c.start || null,
          end: c.start ? endAfter(c.start, c.minutes) : null,
        }));
      if (items.length > 0) {
        const r = await planDay({ day, items });
        if ("error" in r) return setError(r.error);
      }
      for (const [id, c] of changed) if (c.off) await missInstance(id);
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
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Pick a time for what matters. Leave the rest blank.
          </p>
        </div>

        <ul className="flex-1 divide-y divide-zinc-200 overflow-y-auto px-5 dark:divide-zinc-800">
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
            const c = changed.get(inst.id) ?? usual(inst);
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
                      {c.off ? "Put it back" : "Not today"}
                    </button>
                  )}
                </div>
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
