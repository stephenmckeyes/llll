// Shown on the Day view until someone has added their first activity.

import { PendingLink } from "./pending-link";

const STARTS = [
  { href: "/activities/new", emoji: "🔁", text: "Add something you do every week" },
  { href: "/settings/calendar/import", emoji: "📅", text: "Bring in your Google, Outlook or Apple calendar" },
  { href: "/adventures", emoji: "🥾", text: "Find a hike, run or ride" },
  { href: "/friends", emoji: "👋", text: "Add a friend" },
];

export function StarterCard() {
  return (
    <section className="flex flex-col gap-2 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="text-base font-semibold">Pick a first step</h2>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {STARTS.map((s) => (
          <li key={s.href}>
            <PendingLink href={s.href} className="flex min-h-11 items-center gap-3 text-sm">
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
