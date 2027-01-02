// The top of the Calendar, Streaks and Total View. What they're getting ready for is
// the title, with how long is left under it; without a goal, the way to set one.

import { countdown } from "@/lib/domain/mission";
import { readMissions } from "@/lib/supabase/missions";

import { PendingLink } from "./pending-link";
import { TopButtons } from "./top-buttons";

export async function DashboardHeader({ today }: { today: string }) {
  const [mission] = await readMissions(today);
  const when = mission && (countdown(mission.targetDate, today) ?? (mission.targetDate ? "Did you do it?" : null));
  return (
    <div className="flex items-center justify-between gap-3">
      <h1 className="sr-only">Calendar</h1>
      <PendingLink
        href={mission ? `/mission?id=${mission.id}` : "/mission/new"}
        className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-50"
      >
        <FlagIcon />
        <span className="min-w-0">
          <span className="font-display line-clamp-2 text-lg font-semibold leading-tight tracking-tight group-hover:underline group-hover:underline-offset-2">
            {mission ? mission.name : "Set a goal"}
          </span>
          {when && <span className="block truncate text-sm leading-tight text-zinc-600 first-letter:uppercase dark:text-zinc-400">{when}</span>}
        </span>
      </PendingLink>
      <div className="flex shrink-0 items-center gap-2">
        <TopButtons />
        <PendingLink
          href="/activities/new"
          ariaLabel="Add activity"
          className="inline-flex h-10 items-center whitespace-nowrap rounded-md bg-zinc-900 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          + Add
        </PendingLink>
      </div>
    </div>
  );
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-500">
      <path d="M6 21V4" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      <path d="M6 4.5h12l-3 4 3 4H6z" fill="currentColor" />
    </svg>
  );
}
