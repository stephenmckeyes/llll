// /levels/workout/new — the workout guide: what to improve, where you are, what it's for, how
// much time there is, and a week that's filled in and can be moved around. /levels/workout
// sends people without a plan here. ?goal= = a goal they already have, already picked;
// ?name=&adventure=&date= = one they were just making in the goal planner.

import { TopButtons } from "@/app/_components/top-buttons";
import { getAdventureCatalog } from "@/app/actions/adventures";
import { getMyLevelResults } from "@/app/actions/levels";
import { getMyLifts } from "@/app/actions/strength";
import { getMyWorkoutPlan } from "@/app/actions/workout-plan";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { goodRun } from "@/lib/domain/good-run";
import { ENDURANCE, knownStart, parseMissionPlan } from "@/lib/domain/mission";
import { scoreSets } from "@/lib/domain/strength";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { readHomeCity } from "@/lib/supabase/home-city";

import { Guide, type MyGoal } from "./guide";

export default async function NewWorkoutPlanPage({ searchParams }: { searchParams: Promise<Partial<Record<"goal" | "name" | "adventure" | "date", string | string[]>>> }) {
  const [{ supabase, user, profile }, { goal, name, adventure, date }] = await Promise.all([requireOnboardedUser(), searchParams]);
  const today = todayInTimeZone(profile.timezone);
  const [catalog, results, lifts, city, mine, { data: missions }] = await Promise.all([
    getAdventureCatalog(),
    getMyLevelResults(),
    getMyLifts(),
    readHomeCity(),
    getMyWorkoutPlan(today),
    supabase
      .from("missions")
      .select("id, name, target_date, plan, activities ( id, name, rhythm, archived_at )")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .is("done_on", null)
      .gt("target_date", today)
      .order("target_date")
      .order("id"),
  ]);
  type Row = { id: string; name: string; target_date: string; plan: unknown; activities: Array<{ id: string; name: string; rhythm: { type?: string } | null; archived_at: string | null }> };
  const goals = ((missions ?? []) as unknown as Row[]).flatMap((m): MyGoal[] => {
    const plan = parseMissionPlan(m.plan);
    // Learning Spanish isn't what a workout is for.
    if (!plan || plan.kind === "learn" || plan.kind === "other") return [];
    return [
      {
        id: m.id,
        name: m.name,
        date: m.target_date,
        goal: { kind: plan.kind, size: plan.size, tri: plan.tri },
        weekly: m.activities.filter((a) => !a.archived_at && a.rhythm?.type !== "single" && a.name !== "Workout plan").map((a) => ({ id: a.id, name: a.name })),
      },
    ];
  });
  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <Guide
        topButtons={<TopButtons />}
        places={catalog.adventures
          .filter((a) => a.status === "approved")
          .map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            place: a.locationLabel,
            lat: a.lat,
            lng: a.lng,
            distanceKm: a.distanceKm,
            elevationGainM: a.elevationGainM,
            estDurationMinutes: a.estDurationMinutes,
            eventUrl: a.eventUrl,
            eventOn: a.eventOn,
            races: a.races,
            goodRun: goodRun(a),
            done: a.doneOn !== null,
            needs: [],
          }))}
        city={city}
        known={Object.fromEntries(ENDURANCE.map((k) => [k, knownStart(results, k, today)]))}
        lifts={scoreSets(lifts.sets, lifts.weights)}
        goals={goals}
        initialGoal={typeof goal === "string" && goals.some((g) => g.id === goal) ? goal : null}
        initialNew={
          typeof name === "string" && name.trim()
            ? {
                name: name.trim().slice(0, 120),
                placeId: typeof adventure === "string" ? adventure : null,
                date: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today ? date : null,
              }
            : null
        }
        hasPlan={mine.plan !== null}
        today={today}
      />
    </main>
  );
}
