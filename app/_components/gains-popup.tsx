"use client";

// Right after a workout is saved: the level it moved, how far that is from what the
// mission takes, and adventures it brought into reach. Only shows when there's
// something to say, and never moves the page (user, Dec 31).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { getGains } from "@/app/actions/gains";
import { Bar, PLAIN_BAR, Track } from "@/app/levels/level-row";
import type { GainRow, Gains } from "@/lib/domain/gains";
import { readDistanceUnit } from "@/lib/ui/distance-unit-client";
import { GAINS_EVENT } from "@/lib/ui/gains";

export function GainsPopup() {
  const path = usePathname();
  const [open, setOpen] = useState<{ id: string; path: string; gains: Gains } | null>(null);
  useEffect(() => {
    let latest: string | null = null;
    const onGains = (e: Event) => {
      const id = (e as CustomEvent<string | null>).detail;
      latest = id;
      setOpen(null);
      if (!id) return;
      void getGains(id, readDistanceUnit())
        .then((gains) => {
          if (gains && latest === id) setOpen({ id, path: window.location.pathname, gains });
        })
        .catch(() => {});
    };
    window.addEventListener(GAINS_EVENT, onGains);
    return () => window.removeEventListener(GAINS_EVENT, onGains);
  }, []);
  // Going somewhere else closes it.
  if (!open || open.path !== path) return null;
  const { rows, mission, opened } = open.gains;
  const rest = opened.count - opened.near.length;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 px-3">
      <div
        key={open.id}
        role="status"
        className="gains pointer-events-auto relative mx-auto flex max-w-md flex-col gap-3 rounded-2xl border border-emerald-600 bg-white p-4 pr-12 shadow-xl dark:border-emerald-500 dark:bg-zinc-900"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={() => setOpen(null)}
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          ✕
        </button>
        {rows.map((r) => (
          <LevelGain key={r.key} row={r} />
        ))}
        {mission && mission.total > 0 && (
          <p className="text-sm">
            {mission.done >= mission.total && mission.total > 1
              ? `All ${mission.total} done this week for `
              : `${mission.done} of ${mission.total} done this week for `}
            <Link href={`/mission?id=${mission.id}`} className="font-medium underline underline-offset-2">
              {mission.name}
            </Link>
          </p>
        )}
        {opened.count > 0 && (
          <p className="text-sm">
            Now in reach:{" "}
            {opened.near.map((a, i) => (
              <span key={a.id}>
                {i > 0 && (rest > 0 ? ", " : " and ")}
                <Link href={`/adventures?open=${a.id}`} className="font-medium underline underline-offset-2">
                  {a.name}
                </Link>
              </span>
            ))}
            {rest > 0 && (
              <>
                {opened.near.length > 0 && " and "}
                <Link href="/adventures?fit=mine" className="font-medium underline underline-offset-2">
                  {opened.near.length > 0 ? `${rest} more` : `${rest} ${rest === 1 ? "adventure" : "adventures"}`}
                </Link>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

function LevelGain({ row: r }: { row: GainRow }) {
  // Starts where it was, then grows to where it is.
  const [share, setShare] = useState(r.from);
  useEffect(() => {
    const t = setTimeout(() => setShare(r.to), 250);
    return () => clearTimeout(t);
  }, [r.to]);
  return (
    <Link href={`/levels/${r.key}`} className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-medium">
          <span aria-hidden>{r.emoji}</span> {r.name}
        </span>
        <span className="shrink-0 text-sm text-zinc-600 dark:text-zinc-400">
          {r.was && `up from ${r.was} to `}
          <span className="font-display text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">{r.now}</span>
        </span>
      </span>
      {r.mark === null ? <Bar share={share} color={PLAIN_BAR} /> : <Track share={share} mark={r.mark} />}
      {r.note && <span className="text-sm text-zinc-600 dark:text-zinc-400">{r.note}</span>}
    </Link>
  );
}
