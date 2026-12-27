// ---------------------------------------------------------------------------
// /levels — starred skills, then the abilities (docs/LEVELS.md). Tapping goes
// ability → skill → the results that prove it. Computed on read.
// ---------------------------------------------------------------------------

import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { NotificationBell } from "@/app/_components/notification-bell";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { LevelsHome } from "./levels-home";

export default async function LevelsPage() {
  const { profile } = await requireOnboardedUser();
  const [results, favorites] = await Promise.all([getMyLevelResults(), getFavoriteSkills()]);
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
        <NotificationBell />
      </header>
      <LevelsHome
        results={results}
        favorites={favorites}
        todayStr={todayInTimeZone((profile as { timezone?: string | null }).timezone)}
      />
    </main>
  );
}
