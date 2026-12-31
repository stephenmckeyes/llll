// ---------------------------------------------------------------------------
// /levels — what the mission takes, then the levels someone has, and the rest behind
// "More" (docs/LEVELS.md). Tapping goes to the skill and the results that prove it.
// ---------------------------------------------------------------------------

import { getHealth } from "@/app/actions/health";
import { getMyCertificates, getMySteps } from "@/app/actions/kit";
import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { getMyLifts } from "@/app/actions/strength";
import { getMyWorkoutPlan } from "@/app/actions/workout-plan";
import { TopButtons } from "@/app/_components/top-buttons";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { planResult } from "@/lib/data/foods";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { workoutLevel } from "@/lib/domain/workout-plan";
import { readMissionGoal } from "@/lib/supabase/missions";

import { LevelsHome } from "./levels-home";

export default async function LevelsPage() {
  const { profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);
  const [results, lifts, favorites, health, steps, certificates, workout, mission] = await Promise.all([
    getMyLevelResults(),
    getMyLifts(),
    getFavoriteSkills(),
    getHealth(todayStr),
    getMySteps(),
    getMyCertificates(),
    getMyWorkoutPlan(todayStr),
    readMissionGoal(todayStr),
  ]);
  return (
    <main className="trail-top [--trail:-22rem] mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
        <TopButtons />
      </header>
      <LevelsHome
        results={results}
        lifts={lifts}
        favorites={favorites}
        health={health}
        nutrition={planResult(health.plan, health.followed, todayStr)}
        workout={workoutLevel(workout)}
        mission={mission}
        steps={steps}
        certificates={certificates}
        todayStr={todayStr}
      />
    </main>
  );
}
