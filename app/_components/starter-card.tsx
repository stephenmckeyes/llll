// First steps for someone who has never added an activity: get ready for something, a few
// that only need saving, or their own calendar. Shown at the top of an empty Day view; gone
// once there's one activity.

import { STARTERS } from "@/lib/domain/starters";

import { PendingLink } from "./pending-link";

const wide =
  "flex min-h-12 items-center justify-center rounded-xl px-4 text-sm font-medium";

export function StarterCard() {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-xl font-semibold tracking-tight">What are you getting ready for?</h2>
      <PendingLink
        href="/mission/new"
        className={`${wide} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300`}
      >
        Pick my mission
      </PendingLink>
      <h2 className="mt-2 text-lg font-semibold tracking-tight">Or add one small thing</h2>
      <ul className="grid grid-cols-2 gap-2">
        {STARTERS.map((s) => (
          <li key={s.key}>
            <PendingLink
              href={`/activities/new?start=${s.key}`}
              className="flex h-full flex-col gap-0.5 rounded-xl border border-zinc-200 bg-white p-3 text-sm hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-zinc-500"
            >
              <span aria-hidden className="text-2xl">{s.emoji}</span>
              <span className="font-medium">{s.name}</span>
              <span className="text-zinc-500">{s.often}</span>
            </PendingLink>
          </li>
        ))}
      </ul>
      <PendingLink
        href="/activities/new"
        className={`${wide} border border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900`}
      >
        Something else
      </PendingLink>
      <PendingLink href="/settings/calendar/import" className="flex min-h-12 items-center gap-3 text-sm">
        <span aria-hidden className="text-xl">📅</span>
        <span className="flex-1">Bring in my Google, Outlook or Apple calendar</span>
        <span aria-hidden className="text-zinc-400">›</span>
      </PendingLink>
    </section>
  );
}
