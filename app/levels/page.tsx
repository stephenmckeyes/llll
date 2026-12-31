// ---------------------------------------------------------------------------
// /levels — what the mission takes, a few of someone's own levels, and the four parts
// (Sleep, Nutrition, Fitness, Skills & certs) always at the bottom (docs/LEVELS.md).
// ---------------------------------------------------------------------------

import { TopButtons } from "@/app/_components/top-buttons";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { readMissionGoal } from "@/lib/supabase/missions";

import { AreasBar } from "./areas-bar";
import { readLevels } from "./data";
import { LevelsHome } from "./levels-home";

export default async function LevelsPage() {
  const { profile } = await requireOnboardedUser();
  const [{ areas, ...levels }, mission] = await Promise.all([
    readLevels(),
    readMissionGoal(todayInTimeZone((profile as { timezone?: string | null }).timezone)),
  ]);
  return (
    <main className="trail-top [--trail:-22rem] mx-auto flex h-full w-full max-w-2xl flex-col bg-white px-6 pt-6 dark:bg-zinc-950">
      <header className="flex shrink-0 items-start justify-between gap-3 pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
        <TopButtons />
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-4">
        <LevelsHome {...levels} mission={mission} />
      </div>
      <div className="-mx-6 shrink-0 border-t border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        <AreasBar areas={areas} />
      </div>
    </main>
  );
}
