// First steps for someone who has never added an activity: a few that only need saving, then
// the other ways in. Shown at the top of an empty Day view; gone once there's one activity.

import { STARTERS } from "@/lib/domain/starters";

import { PendingLink } from "./pending-link";

const OTHER = [
  { href: "/adventures", emoji: "🏔️", text: "Pick an adventure to get ready for" },
  { href: "/settings/calendar/import", emoji: "📅", text: "Bring in my Google, Outlook or Apple calendar" },
];

export function StarterCard() {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-xl font-semibold tracking-tight">What do you want to keep doing?</h2>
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
        className="flex min-h-12 items-center justify-center rounded-xl bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        Something else
      </PendingLink>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {OTHER.map((s) => (
          <li key={s.href}>
            <PendingLink href={s.href} className="flex min-h-12 items-center gap-3 text-sm">
              <span aria-hidden className="text-xl">{s.emoji}</span>
              <span className="flex-1">{s.text}</span>
              <span aria-hidden className="text-zinc-400">›</span>
            </PendingLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
