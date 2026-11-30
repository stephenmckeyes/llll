// ---------------------------------------------------------------------------
// GoalBar — a thin progress bar for an activity with a goal (migration
// 0083). Fills by completed ÷ target in the current period. Shared by the
// Day-list row (InstanceRow) and the Grid's activity column.
// ---------------------------------------------------------------------------

export type GoalProgress = {
  completed: number;
  target: number;
  period: "week" | "month" | "total";
};

const GOAL_PERIOD_LABEL: Record<GoalProgress["period"], string> = {
  week: "this week",
  month: "this month",
  total: "total",
};

export function GoalBar({
  progress,
  compact = false,
}: {
  progress: GoalProgress;
  /** Grid cell: smaller, no period label. */
  compact?: boolean;
}) {
  const { completed, target, period } = progress;
  const pct = Math.min(100, Math.round((completed / target) * 100));
  const done = completed >= target;
  return (
    <div
      className={compact ? "mt-1" : "mt-1.5"}
      title={`Goal: ${completed} of ${target} ${GOAL_PERIOD_LABEL[period]}`}
    >
      <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
        <span className="truncate">{compact ? "Goal" : `Goal · ${GOAL_PERIOD_LABEL[period]}`}</span>
        <span className="tabular-nums">
          {completed}/{target}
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

/** Count completed dates falling in the current goal period. */
export function goalCompletedInPeriod(
  completedDates: Iterable<string>,
  period: GoalProgress["period"],
  bounds: { wkStart: string; wkEnd: string; moStart: string; moEnd: string }
): number {
  let n = 0;
  for (const d of completedDates) {
    if (period === "total") n++;
    else if (period === "week" && d >= bounds.wkStart && d <= bounds.wkEnd) n++;
    else if (period === "month" && d >= bounds.moStart && d <= bounds.moEnd) n++;
  }
  return n;
}
