// ---------------------------------------------------------------------------
// TopButtons — Settings and the bell (with its unread badge), at the top right
// of every main page. Not on the pages opened within those, Add Activity, or
// anything that pops up. Settings itself leaves the gear out.
// ---------------------------------------------------------------------------

import { Suspense } from "react";

import { NotificationsBadge } from "./notifications-badge";
import { PendingLink } from "./pending-link";

const iconBtnClasses =
  "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-zinc-300 text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900";

export function TopButtons({ gear = true }: { gear?: boolean }) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      {gear && (
        <PendingLink href="/settings" ariaLabel="Settings" className={iconBtnClasses}>
          <GearIcon />
        </PendingLink>
      )}
      <PendingLink href="/notifications" ariaLabel="Notifications" className={iconBtnClasses}>
        <BellIcon />
        {/* Counting takes a dozen lookups; the page doesn't wait for them. */}
        <Suspense fallback={null}>
          <NotificationsBadge />
        </Suspense>
      </PendingLink>
    </div>
  );
}

function GearIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden
    >
      <path d="M18 16v-5a6 6 0 0 0-12 0v5l-2 2h16z" />
      <path d="M10 20a2 2 0 1 0 4 0" />
    </svg>
  );
}
