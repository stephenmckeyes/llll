"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { dropOnce, finishOnce, moveOnce, reopenOnce, settleDays, unsettleDays } from "@/app/actions/catch-up";
import { celebrate } from "@/lib/ui/celebrate";
import type { PastGroup } from "@/lib/domain/unlabeled";

type Group = PastGroup & { name: string; severalDays: boolean };

const btn =
  "relative inline-flex min-h-10 touch-manipulation items-center justify-center rounded-md border border-zinc-300 px-3 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const primary =
  "min-h-12 w-full touch-manipulation rounded-md bg-zinc-900 px-4 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";

const at = (ymd: string) => new Date(`${ymd}T00:00:00`);
const long = (ymd: string) => at(ymd).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const short = (ymd: string) => at(ymd).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {text}
    </p>
  ) : null;
}

export function CatchUpView({ groups: loaded, today }: { groups: Group[]; today: string }) {
  // As first opened: a row that was dealt with stays, with its Undo.
  const [groups] = useState(loaded);
  const once = groups.filter((g) => !g.repeats);
  const repeating = groups.filter((g) => g.repeats);
  if (groups.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-zinc-600 dark:text-zinc-400">Nothing is waiting. Every past day is marked.</p>
        <Link href="/" className={`${btn} w-fit`}>
          Go to today
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {once.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Do you still need to do these?</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {once.map((g) => (
              <OnceRow key={g.activityId} group={g} today={today} />
            ))}
          </ul>
        </section>
      )}
      {repeating.length > 0 && <Repeating groups={repeating} />}
    </div>
  );
}

function OnceRow({ group: g, today }: { group: Group; today: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** What was decided, and how to take it back. */
  const [settled, setSettled] = useState<{ text: string; undo: () => Promise<{ ok: true } | { error: string }> } | null>(null);
  const ids = g.days.map((d) => d.id);
  const [first] = g.days;

  const run = (work: () => Promise<{ error: string } | { text: string; made?: string[]; movedFrom?: string }>) =>
    start(async () => {
      setError(null);
      const r = await work();
      if ("error" in r) return setError(r.error);
      setSettled({
        text: r.text,
        undo: () => (r.movedFrom ? moveOnce(first.id, r.movedFrom) : reopenOnce(ids, r.made ?? [])),
      });
    });
  const move = (to: string, text: string) =>
    run(async () => {
      const r = await moveOnce(first.id, to);
      return "error" in r ? r : { text, movedFrom: first.day };
    });

  return (
    <li className="flex flex-col gap-2.5 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words font-semibold">{g.name}</span>
        <span className="shrink-0 text-sm text-zinc-500">
          {g.days.length > 1 ? `${short(first.day)} to ${short(g.days[g.days.length - 1].day)}` : long(first.day)}
        </span>
      </div>
      {settled ? (
        <p className="flex min-h-10 items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
          {settled.text}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await settled.undo();
                if ("error" in r) setError(r.error);
                else setSettled(null);
              })
            }
            className="min-h-10 px-1 font-medium text-zinc-900 underline underline-offset-2 disabled:opacity-50 dark:text-zinc-100"
          >
            Undo
          </button>
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {!g.severalDays && (
            <>
              <button type="button" disabled={pending} onClick={() => move(today, "On today.")} className={btn}>
                Today
              </button>
              <span className={`${btn} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900 dark:has-[:focus-visible]:ring-zinc-50`}>
                <span aria-hidden>Another day</span>
                <input
                  type="date"
                  min={today}
                  disabled={pending}
                  aria-label={`Move ${g.name} to another day`}
                  onChange={(e) => {
                    const to = e.target.value;
                    if (to >= today) move(to, `On ${long(to)}.`);
                  }}
                  onClick={(e) => {
                    // With a mouse only the hidden calendar icon would open it.
                    if (!window.matchMedia("(pointer: fine)").matches) return;
                    try {
                      e.currentTarget.showPicker();
                    } catch {
                      // An old browser: typing still works.
                    }
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </span>
            </>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const r = await finishOnce(ids);
                if ("error" in r) return r;
                celebrate();
                return { text: "Done.", made: r.made };
              })
            }
            className={btn}
          >
            Did it
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const r = await dropOnce(ids);
                return "error" in r ? r : { text: "Dropped. It’s in Total View, under Past." };
              })
            }
            className={btn}
          >
            Drop
          </button>
        </div>
      )}
      <Problem text={error} />
    </li>
  );
}

/** The last few days are the ones anyone remembers; the rest open on a tap. */
const SHOWN = 7;

function Repeating({ groups }: { groups: Group[] }) {
  const [did, setDid] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState<{ made: string[]; done: number; missed: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const all = groups.flatMap((g) => g.days.map((d) => d.id));
  const missed = all.filter((id) => !did.has(id));

  const mark = (ids: string[], on: boolean) =>
    setDid((prev) => {
      const next = new Set(prev);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });

  if (saved) {
    return (
      <section className="flex flex-col items-start gap-3">
        <h2 className="text-lg font-semibold tracking-tight">That’s settled</h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          {[saved.done > 0 && `${days(saved.done)} done`, saved.missed > 0 && `${days(saved.missed)} let go`]
            .filter(Boolean)
            .join(", ")}
          . Nothing was added to today.
        </p>
        <div className="flex gap-2">
          <Link href="/" className={btn}>
            Go to today
          </Link>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await unsettleDays(all, saved.made);
                if ("error" in r) setError(r.error);
                else setSaved(null);
              })
            }
            className={btn}
          >
            {pending ? "One moment…" : "Undo"}
          </button>
        </div>
        <Problem text={error} />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-1">
      <h2 className="text-lg font-semibold tracking-tight">These repeat</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Tap the days you did. The rest count as missed.</p>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {groups.map((g) => {
          const ids = g.days.map((d) => d.id);
          const every = ids.every((id) => did.has(id));
          const showAll = open.has(g.activityId) || g.days.length <= SHOWN + 1;
          const shown = showAll ? g.days : g.days.slice(-SHOWN);
          return (
            <li key={g.activityId} className="flex flex-col gap-2.5 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-words font-semibold">{g.name}</span>
                {g.days.length > 1 && (
                  <button
                    type="button"
                    aria-pressed={every}
                    onClick={() => mark(ids, !every)}
                    className="min-h-10 shrink-0 px-1 text-sm font-medium underline underline-offset-2"
                  >
                    {every ? "Clear" : `Did all ${g.days.length}`}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {!showAll && (
                  <button
                    type="button"
                    onClick={() => setOpen((prev) => new Set(prev).add(g.activityId))}
                    className="min-h-10 rounded-full px-3 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                  >
                    {g.days.length - SHOWN} earlier
                  </button>
                )}
                {shown.map((d) => {
                  const on = did.has(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => mark([d.id], !on)}
                      className={`min-h-10 touch-manipulation rounded-full border px-3 text-sm font-medium tabular-nums ${
                        on
                          ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                          : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                      }`}
                    >
                      {on && "✓ "}
                      {short(d.day)}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-0 -mx-6 bg-white px-6 pb-4 pt-3 dark:bg-zinc-950">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await settleDays([...did], missed);
              if ("error" in r) return setError(r.error);
              if (did.size > 0) celebrate();
              setSaved({ made: r.made, done: did.size, missed: missed.length });
            })
          }
          className={primary}
        >
          {pending
            ? "Saving…"
            : did.size === 0
              ? `Start fresh: let ${days(all.length)} go`
              : missed.length === 0
                ? `Save ${days(did.size)} done`
                : `Save ${days(did.size)} done, let ${missed.length} go`}
        </button>
        <Problem text={error} />
      </div>
    </section>
  );
}
