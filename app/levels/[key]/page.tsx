// Everything under /levels: fitness, sleep, nutrition, an ability, a sport, a strength
// area, an exercise, and Skills with its five-step skills and certificates. A skill opened from an ability goes back to it
// (?from=), and so does an exercise opened from an area.

import { notFound, redirect } from "next/navigation";

import { getFoodPlans, getHealth } from "@/app/actions/health";
import { getMyCertificates, getMySteps } from "@/app/actions/kit";
import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { getMyLifts } from "@/app/actions/strength";
import { getMyWorkoutPlan } from "@/app/actions/workout-plan";
import { TopButtons } from "@/app/_components/top-buttons";
import { BackButton } from "@/app/_components/back-button";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { abilityFor } from "@/lib/domain/abilities";
import { planResult } from "@/lib/data/foods";
import { canFavorite } from "@/lib/domain/coach-specialties";
import { healthFor } from "@/lib/domain/health";
import { isSkillKey } from "@/lib/domain/levels";
import { stepSkillFor } from "@/lib/domain/steps";
import { QUALITIES, areaFor, isQuality, liftFor, scoreSets } from "@/lib/domain/strength";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { workoutLevel } from "@/lib/domain/workout-plan";

import { AbilityView } from "../ability-view";
import { CertificatesView } from "../certificates-view";
import { FavoriteStar } from "../favorite-star";
import { FitnessView } from "../fitness-view";
import { NutritionView } from "../nutrition-view";
import { SkillView } from "../skill-view";
import { SkillsView } from "../skills-view";
import { SleepView } from "../sleep-view";
import { StepView } from "../step-view";
import { WorkoutView } from "../workout-view";
import { AreaView, LiftView, StrengthView } from "../strength-view";

export default async function LevelPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ from?: string | string[]; as?: string | string[] }>;
}) {
  const [{ key }, { from, as }] = await Promise.all([params, searchParams]);
  const ability = abilityFor(key);
  const health = healthFor(key);
  const skill = isSkillKey(key) ? key : null;
  const area = areaFor(key);
  const lift = liftFor(key);
  const step = stepSkillFor(key);
  // The same sets read as strength, power or endurance.
  const quality = isQuality(as) ? as : "strength";
  if (!ability && !health && !skill && !area && !lift && !step && !["fitness", "workout", "skills", "certificates"].includes(key))
    notFound();
  const { profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);

  let back = { href: "/levels", name: "Levels" };
  if (ability || key === "workout") back = { href: "/levels/fitness", name: "Fitness" };
  const parent = skill && typeof from === "string" ? abilityFor(from) : null;
  if (parent) back = { href: `/levels/${parent.key}`, name: parent.name };

  if (step || key === "certificates") back = { href: "/levels/skills", name: "Skills" };
  if (area) back = { href: `/levels/${quality}`, name: QUALITIES[quality].short };
  if (lift) {
    const on = (typeof from === "string" ? areaFor(from) : null) ?? areaFor(lift.main[0])!;
    back = { href: `/levels/${on.key}?as=${quality}`, name: on.name };
  }

  const favorites = canFavorite(key) ? getFavoriteSkills() : null;
  let body: React.ReactNode;
  if (health) {
    const [data, food] = await Promise.all([getHealth(todayStr), health.key === "nutrition" ? getFoodPlans(todayStr) : null]);
    body = food ? (
      <NutritionView
        data={data}
        food={food}
        results={Object.fromEntries(food.plans.map((p) => [p.id, planResult(p.plan, data.followed, todayStr)]))}
        todayStr={todayStr}
      />
    ) : (
      <SleepView data={data} todayStr={todayStr} />
    );
  } else if (step) {
    body = <StepView skillKey={step.key} initial={(await getMySteps())[step.key] ?? null} />;
  } else if (key === "workout") {
    const [data, lifts] = await Promise.all([getMyWorkoutPlan(todayStr), getMyLifts()]);
    if (!data.plan) redirect("/levels/workout/new");
    body = <WorkoutView plan={data.plan} data={data} lifts={scoreSets(lifts.sets, lifts.weights)} todayStr={todayStr} />;
  } else if (key === "certificates") {
    body = <CertificatesView certificates={await getMyCertificates()} todayStr={todayStr} />;
  } else if (key === "skills") {
    const [steps, certificates] = await Promise.all([getMySteps(), getMyCertificates()]);
    body = <SkillsView steps={steps} certificates={certificates} todayStr={todayStr} />;
  } else if (skill) {
    body = <SkillView skillKey={skill} results={await getMyLevelResults()} todayStr={todayStr} />;
  } else if (area || lift || isQuality(key)) {
    const props = { lifts: await getMyLifts(), todayStr };
    body = area ? (
      <AreaView area={area.key} quality={quality} {...props} />
    ) : lift ? (
      <LiftView lift={lift} quality={quality} {...props} />
    ) : (
      <StrengthView quality={isQuality(key) ? key : "strength"} {...props} results={await getMyLevelResults()} />
    );
  } else if (ability) {
    body = <AbilityView abilityKey={ability.key} results={await getMyLevelResults()} todayStr={todayStr} />;
  } else {
    const [results, lifts, workout] = await Promise.all([getMyLevelResults(), getMyLifts(), getMyWorkoutPlan(todayStr)]);
    body = <FitnessView results={results} lifts={lifts} workout={workoutLevel(workout)} todayStr={todayStr} />;
  }
  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-4 bg-white p-6 pb-28 dark:bg-zinc-950">
      <div className="flex items-center justify-between gap-3">
        <BackButton href={back.href} label={back.name} />
        <div className="flex items-center gap-1">
          {favorites && <FavoriteStar key={key} levelKey={key} favorite={(await favorites).includes(key)} />}
          <TopButtons />
        </div>
      </div>
      {body}
    </main>
  );
}
