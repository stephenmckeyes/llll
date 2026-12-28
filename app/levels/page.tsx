// ---------------------------------------------------------------------------
// /levels — starred skills, then Fitness, Sleep and Nutrition (docs/LEVELS.md).
// Tapping goes Fitness → ability → skill → the results that prove it.
// ---------------------------------------------------------------------------

import { getHealth } from "@/app/actions/health";
import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { getMyLifts } from "@/app/actions/strength";
import { NotificationBell } from "@/app/_components/notification-bell";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { planResult } from "@/lib/data/foods";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { LevelsHome } from "./levels-home";

export default async function LevelsPage() {
  const { profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);
  const [results, lifts, favorites, health] = await Promise.all([
    getMyLevelResults(),
    getMyLifts(),
    getFavoriteSkills(),
    getHealth(todayStr),
  ]);
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
        <NotificationBell />
      </header>
      <LevelsHome
        results={results}
        lifts={lifts}
        favorites={favorites}
        health={health}
        nutrition={planResult(health.plan, health.followed, todayStr)}
        todayStr={todayStr}
      />
    </main>
  );
}
