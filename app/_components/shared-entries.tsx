"use client";

// ---------------------------------------------------------------------------
// SharedEntries — read-only workout / form of an activity a friend shared:
// what they logged on the open occurrence, the plan (or questions), and their
// history with charts. Logged results are present only when they share progress
// (enforced in get_shared_activity_entries, migration 0101).
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";

import { getSharedActivityEntries, type SharedEntryData } from "@/app/actions/entries";
import { EntryHistoryView } from "@/app/_components/entry-charts";
import { EntryDetails } from "@/app/_components/entry-modals";
import {
  FORM_FIELD_TYPE_LABEL,
  formatTarget,
  planDistUnit,
  type FormSchema,
  type WorkoutPlan,
} from "@/lib/domain/entries";

const HEADING = "mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500";

export function SharedEntries({
  activityId,
  scheduledFor,
}: {
  activityId: string;
  /** The open occurrence's date, or null for a rhythm-level open. */
  scheduledFor: string | null;
}) {
  const [data, setData] = useState<SharedEntryData | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getSharedActivityEntries(activityId)
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activityId]);

  if (!data) return null;

  const here = scheduledFor
    ? data.entries.filter((e) => e.scheduledFor === scheduledFor)
    : [];

  return (
    <>
      {here.length > 0 && (
        <div className="mt-5">
          <h3 className={HEADING}>Logged</h3>
          <div className="flex flex-col gap-3">
            {here.map((e) => (
              <div
                key={e.completionId}
                className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800"
              >
                <EntryDetails logged={e} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5">
        <h3 className={HEADING}>{data.kind === "workout" ? "Workout" : "Form"}</h3>
        {data.kind === "workout" ? (
          <ul className="flex flex-col gap-1.5 text-sm">
            {(data.schema as WorkoutPlan).exercises.map((x) => (
              <li key={x.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words font-medium">{x.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                  {formatTarget(
                    x,
                    (data.schema as WorkoutPlan).unit,
                    planDistUnit(data.schema as WorkoutPlan)
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="flex flex-col gap-1.5 text-sm">
            {(data.schema as FormSchema).fields.map((f) => (
              <li key={f.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">{f.label}</span>
                <span className="shrink-0 text-xs text-zinc-500">
                  {FORM_FIELD_TYPE_LABEL[f.type]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {data.entries.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="mt-5 min-h-11 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            {showHistory ? "Hide history" : `Show history (${data.entries.length})`}
          </button>
          {showHistory && <EntryHistoryView history={data.entries} />}
        </>
      )}
    </>
  );
}
