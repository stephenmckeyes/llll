"use client";

// ---------------------------------------------------------------------------
// ConflictsList — /notifications section listing things at the same time today.
// "Got it" is remembered on every device (conflict_acknowledgements, 0036).
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  acknowledgeConflict,
  type NotificationConflict,
} from "@/app/actions/conflicts";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useHoursSwitch } from "@/lib/ui/hours-mode";

export function ConflictsList({
  conflicts,
}: {
  conflicts: NotificationConflict[];
}) {
  const router = useRouter();
  const timeFormat = useTimeFormat();
  const [locallyAcked, setLocallyAcked] = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();
  const { pick } = useHoursSwitch();

  const visible = conflicts.filter((c) => !locallyAcked.has(c.pairKey));

  function ack(key: string) {
    setLocallyAcked((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    startTransition(async () => {
      await acknowledgeConflict(key);
      router.refresh();
    });
  }

  if (visible.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
        Conflicts ({visible.length})
      </h2>
      <ul className="flex flex-col gap-2">
        {visible.map((c) => (
          <li
            key={c.pairKey}
            className="rounded-md border-2 border-amber-400 bg-amber-50 p-3 text-sm dark:border-amber-600 dark:bg-amber-950"
          >
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Scheduling conflict today
            </p>
            <p className="mt-1 text-amber-900/90 dark:text-amber-100">
              <span className="font-medium">{c.a.name}</span> (
              {formatTimeRange(c.a.start, c.a.end, timeFormat)}) overlaps
              with <span className="font-medium">{c.b.name}</span> (
              {formatTimeRange(c.b.start, c.b.end, timeFormat)}).
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <Link
                href={`/?view=day&date=${c.date}`}
                onClick={() => pick(true)}
                className="text-xs font-medium text-amber-900 underline underline-offset-2 dark:text-amber-100"
              >
                See the day by the hour
              </Link>
              <button
                type="button"
                onClick={() => ack(c.pairKey)}
                className="rounded-md bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Got it
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
