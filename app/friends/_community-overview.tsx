"use client";

// ---------------------------------------------------------------------------
// CommunityOverview — the fixed top of every Home: how this week is going
// together, and what's next. Same for every group and club, straight from the
// calendar data, so nobody has to set it up.
// ---------------------------------------------------------------------------

import type { CommunityActivityBundle } from "@/app/actions/communities";
import { togetherThisWeek } from "@/lib/domain/community";

export function CommunityOverview({
  bundle,
  canAdd,
  onOpenCalendar,
}: {
  bundle: CommunityActivityBundle;
  canAdd: boolean;
  onOpenCalendar: () => void;
}) {
  const { todayStr } = bundle;
  const names = new Map(bundle.ownedActivities.map((a) => [a.activityId, a.name]));
  const live = bundle.ownedInstances.filter((i) => names.has(i.activityId));
  const week = togetherThisWeek(live, bundle.aggregateByInstance, todayStr);
  const next = live
    .filter((i) => i.status === "pending" && i.scheduledFor >= todayStr)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))
    // Each activity once, at its next day: a daily one shouldn't fill the list.
    .filter((i, n, all) => all.findIndex((x) => x.activityId === i.activityId) === n)
    .slice(0, 5);

  if (names.size === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
        <p>Nothing planned together yet.</p>
        {canAdd && (
          <button
            type="button"
            onClick={onOpenCalendar}
            className="min-h-11 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Plan the first activity
          </button>
        )}
      </div>
    );
  }

  const pct = week.planned ? Math.round((week.done / week.planned) * 100) : 0;
  return (
    <>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-500">This week together</h3>
        {week.planned === 0 ? (
          <p className="text-sm text-zinc-500">Nothing due so far this week.</p>
        ) : (
          <>
            <p className="text-sm">
              <span className="text-2xl font-semibold tabular-nums">{week.done}</span> of {week.planned} done
            </p>
            <div
              role="progressbar"
              aria-label="Done together this week"
              aria-valuenow={week.done}
              aria-valuemin={0}
              aria-valuemax={week.planned}
              className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
            >
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Next up</h3>
        {next.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing coming up.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {next.map((i) => (
              <li key={i.instanceId}>
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900"
                >
                  <span className="min-w-0 truncate font-medium">{names.get(i.activityId)}</span>
                  <span className="shrink-0 text-xs text-zinc-500">
                    {i.scheduledFor === todayStr
                      ? "Today"
                      : new Date(`${i.scheduledFor}T12:00:00`).toLocaleDateString(undefined, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
