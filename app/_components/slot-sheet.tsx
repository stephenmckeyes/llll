"use client";

// What opens when you tap an empty hour: the day's things that have no time yet,
// to put one of them there, or something new.

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { planDay } from "@/app/actions/plan";
import { endAfter, toHhmm } from "@/lib/domain/day-hours";
import type { TagMap } from "@/lib/domain/tags";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import type { DayInstance } from "./day-list";
import { NewActivityModal } from "./new-activity-modal";

const LENGTHS = [
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 120, label: "2 hours" },
];

export function SlotSheet({
  day,
  at,
  anyTime,
  tagMap,
  onClose,
}: {
  day: string;
  /** Minutes from midnight. */
  at: number;
  /** That day's things with no time, still to do. */
  anyTime: DayInstance[];
  tagMap: TagMap;
  onClose: () => void;
}) {
  const router = useRouter();
  const timeFormat = useTimeFormat();
  const [minutes, setMinutes] = useState(30);
  // Nothing to put there: straight to something new.
  const [adding, setAdding] = useState(anyTime.length === 0);
  const [saving, startSaving] = useTransition();
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useBodyScrollLock();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const start = toHhmm(at);
  const end = endAfter(start, minutes);

  if (adding) {
    return (
      <NewActivityModal
        startDate={day}
        initial={{ scheduled_times: [start], scheduled_end_times: anyTime.length > 0 ? [end] : [] }}
        tagMap={tagMap}
        onClose={onClose}
      />
    );
  }

  function put(inst: DayInstance) {
    setPicked(inst.id);
    setError(null);
    startSaving(async () => {
      const r = await planDay({ day, items: [{ id: inst.id, start, end }] });
      if ("error" in r) return setError(r.error);
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="slot-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[70svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex flex-col gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="slot-title" className="text-xl font-semibold tracking-tight">
            {formatTimeRange(start, end, timeFormat)}
          </h2>
          <div className="flex gap-1.5">
            {LENGTHS.map((l) => (
              <button
                key={l.minutes}
                type="button"
                aria-pressed={minutes === l.minutes}
                onClick={() => setMinutes(l.minutes)}
                className={`min-h-10 flex-1 touch-manipulation rounded-md border text-sm font-medium ${
                  minutes === l.minutes
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <ul className="flex-1 divide-y divide-zinc-200 overflow-y-auto px-5 dark:divide-zinc-800">
          {anyTime.map((inst) => (
            <li key={inst.id}>
              <button
                type="button"
                disabled={saving}
                onClick={() => put(inst)}
                className="flex min-h-12 w-full touch-manipulation items-center justify-between gap-3 text-left font-medium hover:bg-zinc-50 disabled:opacity-60 dark:hover:bg-zinc-900"
              >
                <span className="min-w-0 break-words py-2">{inst.overrideName ?? inst.activity.name}</span>
                {saving && picked === inst.id && <span className="shrink-0 text-sm text-zinc-500">Saving…</span>}
              </button>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="px-5 pb-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 flex-1 rounded-md border border-zinc-300 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="min-h-11 flex-1 rounded-md bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Something new
          </button>
        </div>
      </div>
    </div>
  );
}
