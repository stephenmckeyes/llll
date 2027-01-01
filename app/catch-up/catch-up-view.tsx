"use client";

// Catching up, as little to look at as possible (user, Jan 1): the past week as circles to
// tap, three words for a one-time thing, one Save for all of it. One color, for what's
// picked; no boxes or lines. What isn't tapped counts as missed, except one-time things:
// those wait until something is said about them.

import Link from "next/link";
import { useState, useTransition } from "react";

import { saveCatchUp, undoCatchUp, type CatchUp } from "@/app/actions/catch-up";
import { weeksBack, type PastGroup } from "@/lib/domain/unlabeled";
import { celebrate } from "@/lib/ui/celebrate";
import { scrollToTop } from "@/lib/ui/scroll-to-top";

type Group = PastGroup & { name: string; per: string | null; severalDays: boolean };
type Say = "did" | "today" | "drop";

const primary =
  "flex min-h-12 w-full touch-manipulation items-center justify-center rounded-lg bg-zinc-900 px-4 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const quiet =
  "min-h-11 touch-manipulation rounded-lg px-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-900";
const on = "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900";

const at = (ymd: string) => new Date(`${ymd}T00:00:00`);
const long = (ymd: string) => at(ymd).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const short = (ymd: string) => at(ymd).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function CatchUpView({ groups: loaded, today }: { groups: Group[]; today: string }) {
  // As first opened, so Undo has something to go back to.
  const [groups] = useState(loaded);
  const once = groups.filter((g) => !g.repeats);
  const repeating = groups.filter((g) => g.repeats);
  const weeks = weeksBack(today, repeating.reduce((a, g) => (g.days[0].day < a ? g.days[0].day : a), today));
  const week = weeks[weeks.length - 1];
  const older = repeating.reduce((n, g) => n + g.days.filter((d) => d.day < week[0]).length, 0);
  const total = repeating.reduce((n, g) => n + g.days.length, 0);

  const [did, setDid] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<ReadonlyMap<string, Say>>(new Map());
  // Nothing in the past week: then the older ones are what it's about.
  const [all, setAll] = useState(older === total);
  const [saved, setSaved] = useState<{ what: CatchUp; made: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const mark = (ids: string[], yes: boolean) =>
    setDid((prev) => {
      const next = new Set(prev);
      for (const id of ids) if (yes) next.add(id); else next.delete(id);
      return next;
    });
  const say = (id: string, x: Say) =>
    setSaid((prev) => {
      const next = new Map(prev);
      if (next.get(id) === x) next.delete(id);
      else next.set(id, x);
      return next;
    });

  const count = (x: Say) => once.filter((g) => said.get(g.activityId) === x).length;
  const done = did.size + count("did");
  const missed = total - did.size + count("drop");
  const sum = [done && `${done} done`, missed && `${missed} missed`, count("today") && `${count("today")} to today`].filter(Boolean).join(", ");

  if (groups.length === 0)
    return (
      <div className="flex flex-col gap-4">
        <p className="text-zinc-600 dark:text-zinc-400">Nothing is waiting. Every past day is marked.</p>
        <Link href="/" className={primary}>
          Go to today
        </Link>
      </div>
    );

  const problem = error && (
    <p role="alert" className="pt-2 text-sm text-red-600 dark:text-red-400">
      {error}
    </p>
  );

  if (saved) {
    const waiting = once.length - said.size;
    return (
      <div className="flex flex-col gap-4">
        <p>
          Saved: {sum}.{waiting > 0 && ` ${waiting === 1 ? "One one-time thing is" : `${waiting} one-time things are`} still waiting.`}
        </p>
        <Link href="/" className={primary}>
          Go to today
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await undoCatchUp(saved.what, saved.made).catch(() => ({ error: "Couldn't undo that. Try again." }));
              if ("error" in r) setError(r.error);
              else setSaved(null);
            })
          }
          className={quiet}
        >
          {pending ? "One moment…" : "Undo"}
        </button>
        {problem}
      </div>
    );
  }

  function save() {
    const idsOf = (x: Say) => once.filter((g) => said.get(g.activityId) === x).map((g) => g.days.map((d) => d.id));
    const what: CatchUp = {
      done: [...did],
      missed: repeating.flatMap((g) => g.days.map((d) => d.id)).filter((id) => !did.has(id)),
      finish: idsOf("did"),
      drop: idsOf("drop"),
      move: once.filter((g) => said.get(g.activityId) === "today").map((g) => ({ id: g.days[0].id, from: g.days[0].day })),
      today,
    };
    start(async () => {
      setError(null);
      const r = await saveCatchUp(what).catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      if ("error" in r) return setError(r.error);
      if (done > 0) celebrate();
      setSaved({ what, made: r.made });
      scrollToTop();
    });
  }

  const shown = all ? weeks : [week];
  return (
    <div className="flex flex-1 flex-col gap-8">
      {once.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold tracking-tight">Still need to do these?</h2>
          <ul>
            {once.map((g) => {
              const last = g.days[g.days.length - 1].day;
              return (
                <li key={g.activityId} className="flex items-center gap-2 py-1">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium leading-snug">{g.name}</span>
                    <span className="block text-sm text-zinc-500">{g.days.length > 1 ? `${short(g.days[0].day)} to ${short(last)}` : long(last)}</span>
                  </span>
                  <span role="group" aria-label={g.name} className="-mr-2 flex shrink-0">
                    {(
                      [
                        ["did", "Did it"],
                        ...(g.severalDays ? [] : [["today", "Today"]]),
                        ["drop", "Drop"],
                      ] as Array<[Say, string]>
                    ).map(([x, label]) => (
                      <button
                        key={x}
                        type="button"
                        aria-pressed={said.get(g.activityId) === x}
                        onClick={() => say(g.activityId, x)}
                        className={said.get(g.activityId) === x ? `min-h-11 touch-manipulation rounded-lg px-2 text-sm font-medium ${on}` : quiet}
                      >
                        {label}
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {repeating.length > 0 && (
        <section className="flex flex-col">
          <h2 className="text-lg font-semibold tracking-tight">Tap what you did</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            The rest count as missed{older > 0 && !all && `, and so ${older === 1 ? "does 1 older day" : `do ${older} older days`}`}.{" "}
            {older > 0 && older < total && (
              <button type="button" onClick={() => setAll(!all)} className="tap font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100">
                {all ? "Hide older days" : "Show them"}
              </button>
            )}
          </p>
          {/* Names what the columns are once, for every row. */}
          <div className="sticky top-0 z-10 flex justify-end bg-white pb-1 pt-3 dark:bg-zinc-950">
            <div aria-hidden className="grid w-full grid-cols-7 text-center text-xs text-zinc-500 sm:w-[22rem]">
              {week.map((d) => (
                <span key={d}>{at(d).toLocaleDateString(undefined, { weekday: "short" })}</span>
              ))}
            </div>
          </div>
          <ul className="flex flex-col gap-2">
            {repeating.map((g) => {
              const byDay = new Map(g.days.map((d) => [d.day, d.id]));
              const rows = shown.filter((w) => w.some((d) => byDay.has(d)));
              if (rows.length === 0) return null;
              const ids = rows.flat().flatMap((d) => byDay.get(d) ?? []);
              const every = ids.every((id) => did.has(id));
              return (
                <li key={g.activityId} className="sm:flex sm:items-start sm:justify-between sm:gap-4">
                  <div className="flex min-h-11 items-center justify-between gap-3 sm:flex-1">
                    <span className="min-w-0 break-words font-medium leading-snug">
                      {g.name}
                      {g.per && <span className="font-normal text-zinc-500"> {g.per}</span>}
                    </span>
                    {ids.length > 1 && (
                      <button type="button" aria-pressed={every} aria-label={`${g.name}: all of them`} onClick={() => mark(ids, !every)} className={`${quiet} -mr-2 shrink-0 sm:mr-0`}>
                        {every ? "None" : "All"}
                      </button>
                    )}
                  </div>
                  <div className="sm:w-[22rem]">
                    {rows.map((w) => (
                      <div key={w[0]}>
                        {all && weeks.length > 1 && (
                          <p className="pt-1 text-xs text-zinc-500">
                            {short(w[0])} to {short(w[6])}
                          </p>
                        )}
                        <div className="grid grid-cols-7">
                          {w.map((d) => {
                            const id = byDay.get(d);
                            if (!id) return <span key={d} />;
                            const yes = did.has(id);
                            return (
                              <button
                                key={d}
                                type="button"
                                aria-pressed={yes}
                                aria-label={`${g.name}, ${long(d)}`}
                                onClick={() => mark([id], !yes)}
                                className="group flex h-12 touch-manipulation items-center justify-center"
                              >
                                <span
                                  className={`flex h-10 w-10 items-center justify-center rounded-full text-base tabular-nums transition-colors ${
                                    yes ? `font-semibold ${on}` : "bg-zinc-100 text-zinc-700 group-hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:group-hover:bg-zinc-800"
                                  }`}
                                >
                                  {Number(d.slice(8))}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="sticky bottom-0 z-10 -mx-6 mt-auto bg-white px-6 pb-4 pt-3 dark:bg-zinc-950">
        <button type="button" disabled={pending || !sum} onClick={save} className={primary}>
          {pending ? "Saving…" : sum ? `Save: ${sum}` : "Save"}
        </button>
        {problem}
      </div>
    </div>
  );
}
