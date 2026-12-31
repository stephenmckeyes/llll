"use client";

// "Review": a minute at the end of the day. Mark what's left, say whether each thing
// was worth it, and leave one line for tomorrow, which Plan shows. Nothing is required,
// and every tap saves itself.

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { completeInstance, missInstance, setInstanceProgress } from "@/app/actions/activities";
import { getDayReview, saveDayNote, setGlad } from "@/app/actions/day-review";
import type { DoneItem } from "@/lib/domain/day-review";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

import type { DayInstance } from "./day-list";
import { StructuredCompleteModal } from "./entry-modals";

const SMALL =
  "min-h-11 shrink-0 touch-manipulation rounded-md border px-3 text-sm font-medium";
const OFF = "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900";
const ON = "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900";

/** Give it `key={day}`: another day starts fresh. */
export function ReviewDaySheet({
  day,
  days,
  onDay,
  pending,
  alsoDone,
  onPlan,
  onClose,
}: {
  day: string;
  /** Today and yesterday. */
  days: Array<{ day: string; label: string; next: string }>;
  onDay: (day: string) => void;
  /** Everything not marked yet that day. */
  pending: DayInstance[];
  /** Done that day as part of a longer stretch ("3 times a week"). */
  alsoDone: string[];
  /** On to planning the day after. */
  onPlan: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  /** What was already done when this opened. Null = still loading. */
  const [loaded, setLoaded] = useState<DoneItem[] | null>(null);
  const [marked, setMarked] = useState<ReadonlyMap<string, "done" | "missed">>(new Map());
  const [glad, setGladHere] = useState<ReadonlyMap<string, boolean | null>>(new Map());
  const [saved, setSaved] = useState("");
  const [note, setNote] = useState("");
  const [entry, setEntry] = useState<DayInstance | null>(null);
  const [error, setError] = useState<string | null>(null);
  useBodyScrollLock();

  const [ids] = useState(alsoDone);
  useEffect(() => {
    let live = true;
    getDayReview(day, ids)
      .catch(() => ({ done: [], note: "" }))
      .then((r) => {
        if (!live) return;
        setLoaded(r.done);
        setSaved(r.note);
        setNote(r.note);
      });
    return () => {
      live = false;
    };
  }, [day, ids]);

  /** Save the line first, so leaving never loses it. */
  function leave(then: () => void) {
    setError(null);
    startSaving(async () => {
      if (loaded && note.trim() !== saved.trim()) {
        const r = await saveDayNote(day, note).catch(() => ({ error: "Couldn't save that. Try again." }));
        if ("error" in r) return setError(r.error);
        setSaved(note);
      }
      if (marked.size > 0) router.refresh();
      then();
    });
  }
  const close = () => leave(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !entry && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function mark(inst: DayInstance, as: "done" | "missed") {
    if (as === "done" && inst.activity.entry_kind) return setEntry(inst);
    setMarked((m) => new Map(m).set(inst.id, as));
    setError(null);
    const times = inst.activity.scheduled_times.length;
    const save =
      as === "missed"
        ? missInstance(inst.id)
        : inst.activity.rhythm.type !== "frequency" && times > 1
          ? setInstanceProgress(inst.id, times)
          : completeInstance(inst.id);
    save.catch(() => {
      setMarked((m) => {
        const next = new Map(m);
        next.delete(inst.id);
        return next;
      });
      setError("Couldn't save that. Try again.");
    });
  }
  function say(id: string, before: boolean | null, value: boolean) {
    const to = before === value ? null : value;
    setGladHere((g) => new Map(g).set(id, to));
    setGlad(id, to)
      .catch(() => ({ error: "" }))
      .then((r) => {
        if (!("error" in r)) return;
        setGladHere((g) => new Map(g).set(id, before));
        setError("Couldn't save that. Try again.");
      });
  }

  const at = days.find((d) => d.day === day) ?? days[0];
  // What was just marked stays where it is, so nothing moves under a thumb.
  const open = pending.filter((i) => i.activity.completion_mode !== "auto" && marked.get(i.id) !== "missed");
  const openIds = new Set(open.map((i) => i.id));
  const done = (loaded ?? []).filter((d) => !openIds.has(d.id));

  const answer = (id: string, first: boolean | null) => {
    const now = glad.has(id) ? glad.get(id)! : first;
    return (
      <span className="flex shrink-0 gap-1.5">
        <button type="button" aria-pressed={now === true} onClick={() => say(id, now, true)} className={`${SMALL} ${now === true ? ON : OFF}`}>
          Glad
        </button>
        <button type="button" aria-pressed={now === false} onClick={() => say(id, now, false)} className={`${SMALL} ${now === false ? ON : OFF}`}>
          Not really
        </button>
      </span>
    );
  };
  const row = "flex min-h-14 items-center justify-between gap-3 py-1.5";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-day-title"
      onClick={close}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="review-day-title" className="text-xl font-semibold tracking-tight">
            Review
          </h2>
          <div className="mt-2 flex gap-1.5">
            {days.map((d) => (
              <button
                key={d.day}
                type="button"
                aria-pressed={d.day === day}
                onClick={() => leave(() => onDay(d.day))}
                className={`min-h-10 flex-1 touch-manipulation rounded-md border text-sm font-medium ${d.day === day ? ON : OFF}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          {open.length > 0 && (
            <section aria-label="Not marked yet">
              <h3 className="text-sm font-semibold">Not marked yet</h3>
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {open.map((i) => (
                  <li key={i.id} className={row}>
                    <span className="min-w-0 break-words font-medium">{i.overrideName ?? i.activity.name}</span>
                    {marked.get(i.id) === "done" ? (
                      answer(i.id, null)
                    ) : (
                      <span className="flex shrink-0 gap-1.5">
                        <button type="button" onClick={() => mark(i, "done")} className={`${SMALL} ${OFF}`}>
                          Done
                        </button>
                        {/* "3 times a week" isn't missed until the week is over. */}
                        {i.activity.rhythm.type !== "frequency" && (
                          <button type="button" onClick={() => mark(i, "missed")} className={`${SMALL} ${OFF}`}>
                            Missed
                          </button>
                        )}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {done.length > 0 && (
            <section aria-label="Done">
              <h3 className="text-sm font-semibold">Glad you did it?</h3>
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {done.map((d) => (
                  <li key={d.id} className={row}>
                    <span className="min-w-0 break-words font-medium">{d.name}</span>
                    {answer(d.id, d.glad)}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!loaded ? (
            <p className="text-sm text-zinc-500">Loading…</p>
          ) : (
            open.length + done.length === 0 && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing was planned.</p>
            )
          )}

          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            What would make {at.next.toLowerCase()} better?
            <input
              type="text"
              maxLength={300}
              value={note}
              disabled={!loaded}
              onChange={(e) => setNote(e.target.value)}
              className="min-h-11 w-full rounded-md border border-zinc-300 bg-white px-3 text-base font-normal dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>
        </div>

        <div className="flex flex-col gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={close} disabled={saving} className={`min-h-11 flex-1 rounded-md border text-sm font-medium ${OFF}`}>
              Close
            </button>
            <button
              type="button"
              onClick={() => leave(onPlan)}
              disabled={saving}
              className="min-h-11 flex-1 rounded-md bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Plan {at.next.toLowerCase()}
            </button>
          </div>
        </div>
      </div>
      {entry && (
        <div onClick={(e) => e.stopPropagation()}>
          <StructuredCompleteModal
            instanceId={entry.id}
            activityId={entry.activity.id}
            activityName={entry.overrideName ?? entry.activity.name}
            onClose={() => setEntry(null)}
            onCompleted={() => {
              setMarked((m) => new Map(m).set(entry.id, "done"));
              setEntry(null);
            }}
          />
        </div>
      )}
    </div>
  );
}
