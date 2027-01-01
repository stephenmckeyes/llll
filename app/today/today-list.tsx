"use client";

import Link from "next/link";
import { useState } from "react";

import { syncTodayNotices } from "@/app/_components/today-notices";
import type { TodayItem } from "@/lib/domain/today";
import { ALL_TODAY, celebrate } from "@/lib/ui/celebrate";

export function TodayList({
  day,
  items,
  tapped,
}: {
  day: string;
  items: TodayItem[];
  tapped: string | null;
}) {
  const [rows, setRows] = useState(items);
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const calendar = `/?view=day&date=${day}`;
  const left = rows.filter((r) => !done.includes(r.instance)).length;

  async function complete(item: TodayItem) {
    setBusy(item.instance);
    setError(null);
    try {
      const res = await fetch("/api/today", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ instance: item.instance }),
      });
      const json = (await res.json()) as { item?: TodayItem | null; error?: string };
      if (!res.ok) throw new Error(json.error);
      if (json.item) {
        const next = json.item;
        setRows((rs) => rs.map((r) => (r.instance === next.instance ? next : r)));
      } else {
        setDone((d) => [...d, item.instance]);
        celebrate(rows.length > 1 && left === 1 ? ALL_TODAY : undefined);
      }
      void syncTodayNotices(false).catch(() => {});
    } catch (e) {
      setError((e instanceof Error && e.message) || "Couldn't save that. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const btn =
    "flex min-h-12 shrink-0 touch-manipulation items-center justify-center rounded-md px-5 text-sm font-medium";
  const primary = `${btn} bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300`;

  return (
    <main className="trail-top mx-auto flex min-h-full w-full max-w-2xl flex-col gap-5 bg-white p-6 dark:bg-zinc-950">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Today</h1>
        <p className="text-sm text-zinc-500">{left === 0 ? "All done." : `${left} left`}</p>
      </header>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => {
            const isDone = done.includes(r.instance);
            return (
              <li
                key={r.instance}
                className={`flex items-center justify-between gap-3 rounded-md border px-4 py-3 ${
                  r.instance === tapped
                    ? "border-zinc-900 dark:border-zinc-100"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <span className={`min-w-0 ${isDone ? "opacity-60" : ""}`}>
                  <span className="block break-words font-medium">{r.name}</span>
                  <span className="block text-xs text-zinc-500">{r.body}</span>
                </span>
                {isDone ? (
                  <span role="status" className="flex min-h-12 items-center text-sm font-medium text-emerald-700 dark:text-emerald-400">
                    ✓ Done
                  </span>
                ) : r.canComplete ? (
                  <button type="button" disabled={busy !== null} onClick={() => complete(r)} className={primary}>
                    {busy === r.instance ? "Saving…" : r.target > 1 ? "+1" : "Complete"}
                  </button>
                ) : r.needsEntry ? (
                  <Link href={calendar} className={primary}>
                    Open
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Link href={calendar} className={`${btn} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900`}>
        Open the calendar
      </Link>
    </main>
  );
}
