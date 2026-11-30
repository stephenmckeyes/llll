// ---------------------------------------------------------------------------
// GoalStrip — the Week / Month calendar's goal progress (migrations 0083 +
// 0093). Calendar pills are too small for a bar each, so the activities with
// a goal get one compact chip apiece above the grid: name, X/Y, thin bar.
// Server-renderable (no hooks). Renders nothing when no activity has a goal.
// ---------------------------------------------------------------------------

import { GoalBar, type GoalProgress } from "@/app/_components/goal-bar";

export type GoalStripItem = {
  activityId: string;
  name: string;
  progress: GoalProgress;
  /** Period wording for this view, e.g. "this week", "wk of Nov 23". */
  periodLabel: string;
};

export function GoalStrip({ items }: { items: GoalStripItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Goals" className="flex gap-2 overflow-x-auto pb-1">
      {items.map((g) => (
        <li
          key={g.activityId}
          className="w-36 shrink-0 rounded-md border border-zinc-200 px-2 py-1.5 dark:border-zinc-800"
        >
          <div className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200" title={g.name}>
            {g.name}
          </div>
          <GoalBar progress={g.progress} compact label={g.periodLabel} />
        </li>
      ))}
    </ul>
  );
}
