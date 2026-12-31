"use client";

// The first thing on a mission: what there is to do for it today, marked right here (user,
// Dec 31). The rows are the calendar's own. With nothing today, it says what's next.

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { MissionView } from "@/app/actions/missions";
import type { DayInstance } from "@/app/_components/day-list";
import { InstanceRow } from "@/app/_components/instance-row";
import { timesOn } from "@/lib/domain/day-hours";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

const ActivityModal = dynamic(() => import("@/app/_components/activity-modal").then((m) => m.ActivityModal));

export type Marks = ReadonlyMap<string, "completed" | "missed">;
const NO_TAGS = {};

export function Today({
  now,
  today,
  marks,
  onMark,
}: {
  now: NonNullable<MissionView["now"]>;
  today: string;
  marks: Marks;
  onMark: (id: string, status: "completed" | "missed" | null) => void;
}) {
  const router = useRouter();
  const timeFormat = useTimeFormat();
  const [open, setOpen] = useState<DayInstance | null>(null);
  const isToday = now.date === today;
  const day = new Date(`${now.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold tracking-tight">{isToday ? "Today" : `Nothing today. Next is ${day}`}</h2>
      {isToday ? (
        <ul className="flex flex-col gap-2">
          {now.items.map((inst) => (
            <InstanceRow
              key={inst.id}
              instance={inst}
              times={timesOn(inst, today)}
              todayStr={today}
              // As it's marked here, so the popup offers to undo it.
              onOpen={() => setOpen({ ...inst, status: marks.get(inst.id) ?? "pending" })}
              resolution={marks.get(inst.id) ?? null}
              onResolve={onMark}
              onUnresolve={(id) => onMark(id, null)}
              tagMap={NO_TAGS}
            />
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {now.items.map((inst) => (
            <li key={inst.id}>
              <button type="button" onClick={() => setOpen(inst)} className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left">
                <span className="min-w-0 truncate font-medium">{inst.overrideName ?? inst.activity.name}</span>
                <span suppressHydrationWarning className="shrink-0 text-sm text-zinc-600 dark:text-zinc-400">
                  {timesOn(inst, now.date)
                    .map((t) => formatTimeRange(t.start, t.end, timeFormat))
                    .join(", ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <ActivityModal
          instance={open}
          todayStr={today}
          tagMap={NO_TAGS}
          onClose={() => {
            setOpen(null);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
