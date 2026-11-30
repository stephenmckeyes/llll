// ---------------------------------------------------------------------------
// GoalBar — a thin progress bar for an activity with a goal (migration
// 0083). Fills by completed ÷ target in the current period. Shared by the
// Day-list row (InstanceRow) and the Grid's activity column.
// ---------------------------------------------------------------------------

import type { GoalProgress } from "@/lib/domain/goal-progress";
import { trimNum } from "@/lib/domain/entries";

export type { GoalProgress };

const GOAL_PERIOD_LABEL: Record<GoalProgress["period"], string> = {
  week: "this week",
  month: "this month",
  total: "total",
};

export function GoalBar({
  progress,
  compact = false,
  label,
}: {
  progress: GoalProgress;
  /** Grid cell: smaller, no period label. */
  compact?: boolean;
  /** Overrides the left-hand text (e.g. the Week strip's "wk of Nov 23"). */
  label?: string;
}) {
  const { completed, target, period, unit } = progress;
  const unitSuffix = unit ? ` ${unit}` : "";
  const pct = Math.min(100, Math.round((completed / target) * 100));
  const done = completed >= target;
  return (
    <div
      className={compact ? "mt-1" : "mt-1.5"}
      title={`Goal: ${trimNum(completed)} of ${target}${unitSuffix} ${label ?? GOAL_PERIOD_LABEL[period]}`}
    >
      <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
        <span className="truncate">
          {label ?? (compact ? "Goal" : `Goal · ${GOAL_PERIOD_LABEL[period]}`)}
        </span>
        <span className="tabular-nums">
          {trimNum(completed)}/{target}
          {unitSuffix}
          {done ? " ✓" : ""}
        </span>
      </div>
      <div
        className={`mt-0.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800 ${
          compact ? "h-1" : "h-1.5"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all ${
            done ? "bg-emerald-500" : "bg-zinc-900 dark:bg-zinc-100"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
