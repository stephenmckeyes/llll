"use client";

// The frame of Total View: a search box, one row of filters, and plain lists. Shared by
// your own Total View and by friends' and groups', so they can't drift apart.

import { useMemo, useState } from "react";

import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import type { Rhythm } from "@/lib/validators/rhythm";

import { Segmented } from "./segmented";

export type Bucket = "active" | "past" | "archived";
type Filter = Bucket | "all";

type Item = { id: string; name: string; bucket: Bucket; repeats: boolean; starred?: boolean; first?: boolean };

export function TotalList<T>({
  rows,
  item,
  row,
}: {
  rows: T[];
  item: (r: T) => Item;
  /** Draws one `<li>`. `tell` is on when its bucket isn't clear from the filter. */
  row: (r: T, tell: boolean) => React.ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  // Looking for something by name looks everywhere.
  const show: Filter = q ? "all" : filter;

  const items = useMemo(
    () =>
      rows
        .map((r) => ({ ...item(r), row: r }))
        .sort((a, b) => Number(!!b.first) - Number(!!a.first) || a.name.localeCompare(b.name)),
    [rows, item]
  );
  const count = (b: Bucket) => items.filter((i) => i.bucket === b).length;

  const found = q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
  const rest = found.filter((i) => !i.starred && (show === "all" || i.bucket === show));
  const lists = [
    // Starred ones are always here, whatever became of them.
    { name: "Starred", of: found.filter((i) => i.starred), tell: true },
    { name: "Repeating", of: rest.filter((i) => i.repeats), tell: show === "all" },
    { name: "One time", of: rest.filter((i) => !i.repeats), tell: show === "all" },
  ].filter((l) => l.of.length > 0);

  return (
    <div className="flex flex-col gap-4 pb-6">
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name"
        aria-label="Search by name"
        className="min-h-11 w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-900"
      />
      <Segmented
        options={[
          ["active", `Active ${count("active")}`],
          ["past", `Past ${count("past")}`],
          ["archived", `Archived ${count("archived")}`],
          ["all", `All ${items.length}`],
        ]}
        value={show}
        onChange={(v) => {
          setSearch("");
          setFilter(v as Filter);
        }}
      />
      {lists.map((l) => (
        <section key={l.name}>
          <h2 className="text-lg font-semibold">{l.name}</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">{l.of.map((i) => row(i.row, l.tell))}</ul>
        </section>
      ))}
      {!lists.some((l) => l.name !== "Starred") && (
        <p className="py-4 text-sm text-zinc-600 dark:text-zinc-400">
          {q ? `Nothing called “${search.trim()}”.` : EMPTY[show]}
        </p>
      )}
    </div>
  );
}

const EMPTY: Record<Filter, string> = {
  active: "Nothing on the calendar right now.",
  past: "Finished, missed and dropped activities end up here.",
  archived: "What you drop and choose to keep for later goes here.",
  all: "Nothing added yet.",
};

/** The line under a name: how often it repeats, or the day it's on. */
export function WhenLine({
  bucket,
  rhythm,
  start,
  end,
  times,
  completedAt,
}: {
  bucket: Bucket;
  rhythm: Rhythm;
  start: string;
  end: string | null;
  times: string[];
  completedAt?: string;
}) {
  const timeFormat = useTimeFormat();
  // Something kept for later has no day that means anything.
  if (rhythm.type !== "single" || bucket === "archived") return summarizeRhythm(rhythm, times);
  if (bucket === "past") return completedAt ? `Done ${shortDate(completedAt)}` : `Planned for ${shortDate(start)}`;
  if (end && end !== start) return `${shortDate(start)} to ${shortDate(end)}`;
  return times[0] ? `${shortDate(start)}, ${formatTime(times[0], timeFormat)}` : shortDate(start);
}

/** "Jul 12", or "Jul 12, 2025" in another year. Takes a day or a full timestamp. */
function shortDate(input: string): string {
  const d = new Date(input.length === 10 ? `${input}T00:00:00` : input);
  if (Number.isNaN(d.getTime())) return input;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

/** The small word after a name that says where it went. */
export function BucketTag({ bucket }: { bucket: Bucket }) {
  if (bucket === "active") return null;
  return (
    <span className="shrink-0 rounded bg-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
      {bucket === "past" ? "Past" : "Archived"}
    </span>
  );
}
