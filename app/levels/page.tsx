// ---------------------------------------------------------------------------
// /levels — running and hiking levels, 1–99 (docs/LEVELS.md). Worked out from
// every run and hike logged: in a workout, on an adventure, or entered here.
// ---------------------------------------------------------------------------

import { getMyLevelResults } from "@/app/actions/levels";
import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { LevelsView } from "./levels-view";

function todayIn(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default async function LevelsPage() {
  const { profile } = await requireOnboardedUser();
  const results = await getMyLevelResults();
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
          <p className="mt-1 text-sm text-zinc-500">
            1 is your first time out, 50 is well trained, 99 is Olympic Trials standard.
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
      <LevelsView results={results} todayStr={todayIn((profile as { timezone?: string | null }).timezone ?? "UTC")} />
    </main>
  );
}
