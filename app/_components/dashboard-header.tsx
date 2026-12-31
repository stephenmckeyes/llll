// The "Mission" title and the buttons at the top right, shared by the dashboard
// ("/") and Total View ("/activities").

import { PendingLink } from "./pending-link";
import { TopButtons } from "./top-buttons";

export function DashboardHeader() {
  return (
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
  );
}
