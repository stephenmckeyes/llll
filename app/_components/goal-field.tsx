"use client";

// ---------------------------------------------------------------------------
// GoalField — the Add/Edit form's "Goal" section (migrations 0083 + 0093):
// "Complete [N] [times | a logged number] [per week | per month | in total]".
// Owns its state and the hidden inputs the server reads (goalTarget /
// goalPeriod, + goalMetric when `withMetric`). Shared by ActivityFormFields
// (modal add + Edit rhythm) and the standalone /activities/new form.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { entryMetrics, type EntryKind } from "@/lib/domain/entries";

export type GoalInitial = {
  goal_target?: number | null;
  goal_period?: string | null;
  goal_metric?: string | null;
};

export function GoalField({
  initial = {},
  entryState,
  withMetric,
}: {
  initial?: GoalInitial;
  /** The entry builder's current form / workout (null until it reports). */
  entryState: { kind: EntryKind | null; schema: unknown } | null;
  /** Render the goalMetric input (only next to an entry builder — when it's
   *  absent the server leaves the stored metric untouched). */
  withMetric: boolean;
}) {
  const [goalTarget, setGoalTarget] = useState<string>(
    initial.goal_target != null ? String(initial.goal_target) : ""
  );
  const [goalPeriod, setGoalPeriod] = useState<"week" | "month" | "total">(
    initial.goal_period === "month" ? "month" : initial.goal_period === "total" ? "total" : "week"
  );
  // Value goal (0093): sum a logged number instead of counting completions.
  // An unknown metric (e.g. its field was removed) falls back to counting.
  const [goalMetric, setGoalMetric] = useState<string>(initial.goal_metric ?? "");
  const metricOptions = entryState ? entryMetrics(entryState.kind, entryState.schema) : null;
  const effectiveGoalMetric =
    metricOptions === null
      ? goalMetric
      : metricOptions.some((m) => m.key === goalMetric)
        ? goalMetric
        : "";

  return (
    <fieldset className="mt-4 flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <legend className="px-1 text-sm font-medium">Goal</legend>
      <input type="hidden" name="goalTarget" value={goalTarget} />
      <input type="hidden" name="goalPeriod" value={goalPeriod} />
      {withMetric && <input type="hidden" name="goalMetric" value={effectiveGoalMetric} />}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-600 dark:text-zinc-400">Complete</span>
        <input
          type="number"
          min={1}
          inputMode="numeric"
          value={goalTarget}
          onChange={(e) => setGoalTarget(e.target.value)}
          placeholder="—"
          aria-label="Goal target"
          className="w-20 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        {metricOptions && metricOptions.length > 0 ? (
          <select
            value={effectiveGoalMetric}
            onChange={(e) => setGoalMetric(e.target.value)}
            aria-label="Goal measures"
            className="max-w-[12rem] rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">times</option>
            {metricOptions.map((m) => (
              <option key={m.key} value={m.key}>
                {m.unit ? `${m.unit} · ${m.label}` : m.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-zinc-600 dark:text-zinc-400">times</span>
        )}
        <select
          value={goalPeriod}
          onChange={(e) => setGoalPeriod(e.target.value as "week" | "month" | "total")}
          aria-label="Goal period"
          className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="week">per week</option>
          <option value="month">per month</option>
          <option value="total">in total</option>
        </select>
      </div>
      <p className="px-1 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
        Shows a progress bar on the calendar. Leave blank for no goal.
      </p>
    </fieldset>
  );
}
