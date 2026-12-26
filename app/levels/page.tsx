// ---------------------------------------------------------------------------
// /levels — the areas levels will cover. Levels will be objective: the same
// standard for everyone, proven by a real activity or adventure. No XP, no
// consistency score, no tag skills (all removed Dec 2026; see docs/LEVELS.md).
// ---------------------------------------------------------------------------

import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { SKILL_AREAS } from "@/lib/domain/skill-tree";

export default async function LevelsPage() {
  await requireOnboardedUser();
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
          <p className="mt-1 text-sm text-zinc-500">
            You&rsquo;ll reach a level by doing something real, like finishing a certain hike. The
            standards aren&rsquo;t set yet, so there are no levels to earn today.
          </p>
          <PendingLink
            href="/reviews"
            className="inline-flex min-h-11 items-center text-sm text-zinc-500 underline underline-offset-2"
          >
            Your reviews
          </PendingLink>
        </div>
        <NotificationBell />
      </header>
      <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {SKILL_AREAS.map((area) => (
          <li key={area.key} className="px-4 py-3">
            <h2 className="font-medium">{area.name}</h2>
            {area.parts.length > 0 && (
              <p className="mt-0.5 text-sm text-zinc-500">{area.parts.join(", ")}</p>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
