// The "Mission" title, the buttons at the top right, and under them what they're getting
// ready for. Shared by the dashboard ("/") and Total View ("/activities").

import { countdown } from "@/lib/domain/mission";
import { readMissions } from "@/lib/supabase/missions";

import { PendingLink } from "./pending-link";
import { TopButtons } from "./top-buttons";

export async function DashboardHeader({ today }: { today: string }) {
  const [mission] = await readMissions(today);
  const when = mission && (countdown(mission.targetDate, today) ?? (mission.targetDate ? "did you do it?" : null));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <PendingLink
          href="/"
          ariaLabel="Home, today"
          className="min-w-0 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-50"
        >
          <h1 className="text-3xl font-semibold tracking-tight">Mission</h1>
        </PendingLink>
        <div className="flex shrink-0 items-center gap-2">
          <TopButtons />
          <PendingLink
            href="/activities/new"
            className="inline-flex items-center whitespace-nowrap rounded-md bg-zinc-900 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-zinc-700 sm:px-4 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            + Add Activity
          </PendingLink>
        </div>
      </div>
      {mission && (
        <PendingLink
          href={`/mission?id=${mission.id}`}
          className="tap flex max-w-full items-center gap-1.5 self-start text-sm text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400"
        >
          <span aria-hidden className="text-emerald-600 dark:text-emerald-500">⚑</span>
          <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">Goal: {mission.name}</span>
          {when && <span className="shrink-0">{when}</span>}
        </PendingLink>
      )}
    </div>
  );
}
