// The four parts of Levels, always at the bottom of the page like the calendar's bar (user,
// Dec 31: "the basic 4 should always be visible"). A dot means something's waiting there.

import { PendingLink } from "@/app/_components/pending-link";

export type Area = { href: string; emoji: string; name: string; now: string; waiting?: boolean };

export function AreasBar({ areas }: { areas: Area[] }) {
  return (
    <nav aria-label="Parts of Levels" className="grid grid-cols-4 gap-1.5">
      {areas.map((a) => (
        <PendingLink
          key={a.href}
          href={a.href}
          className="relative flex min-h-[4.5rem] touch-manipulation flex-col items-center justify-center rounded-lg border border-zinc-200 bg-white px-0.5 text-center hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
        >
          <span aria-hidden className="text-xl leading-6">
            {a.emoji}
          </span>
          <span className="text-xs font-semibold leading-4">{a.name}</span>
          <span className={`text-[11px] leading-4 ${a.waiting ? "font-semibold text-amber-800 dark:text-amber-300" : "text-zinc-600 dark:text-zinc-400"}`}>{a.now}</span>
          {a.waiting && <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500" />}
        </PendingLink>
      ))}
    </nav>
  );
}
