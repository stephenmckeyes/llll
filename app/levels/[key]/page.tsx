// Everything under /levels: fitness, sleep, nutrition, skydiving, an ability, a skill, a
// strength area or an exercise. A skill opened from an ability goes back to it
// (?from=), and so does an exercise opened from an area.

import { notFound } from "next/navigation";

import { getHealth } from "@/app/actions/health";
import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { getMySkydives } from "@/app/actions/skydiving";
import { getMyLifts } from "@/app/actions/strength";
import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { abilityFor } from "@/lib/domain/abilities";
import { planResult } from "@/lib/data/foods";
import { canFavorite } from "@/lib/domain/coach-specialties";
import { healthFor } from "@/lib/domain/health";
import { isSkillKey } from "@/lib/domain/levels";
import { areaFor, liftFor } from "@/lib/domain/strength";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { AbilityView } from "../ability-view";
import { FavoriteStar } from "../favorite-star";
import { FitnessView } from "../fitness-view";
import { NutritionView } from "../nutrition-view";
import { SkillView } from "../skill-view";
import { SkydivingView } from "../skydiving-view";
import { SleepView } from "../sleep-view";
import { AreaView, EnduranceView, LiftView, StrengthView } from "../strength-view";

export default async function LevelPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const [{ key }, { from }] = await Promise.all([params, searchParams]);
  const ability = abilityFor(key);
  const health = healthFor(key);
  const skill = isSkillKey(key) ? key : null;
  const area = areaFor(key);
  const lift = liftFor(key);
  if (!ability && !health && !skill && !area && !lift && key !== "fitness" && key !== "skydiving") notFound();
  const { profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);

  let back = { href: "/levels", name: "Levels" };
  if (ability) back = { href: "/levels/fitness", name: "Fitness" };
  const parent = skill && typeof from === "string" ? abilityFor(from) : null;
  if (parent) back = { href: `/levels/${parent.key}`, name: parent.name };

  if (area) back = { href: "/levels/strength", name: "Strength" };
  if (lift) {
    const on = (typeof from === "string" ? areaFor(from) : null) ?? areaFor(lift.main[0])!;
    back = { href: `/levels/${on.key}`, name: on.name };
  }

  const favorites = canFavorite(key) ? getFavoriteSkills() : null;
  let body: React.ReactNode;
  if (health) {
    const data = await getHealth(todayStr);
    body =
      health.key === "sleep" ? (
        <SleepView data={data} todayStr={todayStr} />
      ) : (
        <NutritionView data={data} result={planResult(data.plan, data.followed, todayStr)} todayStr={todayStr} />
      );
  } else if (key === "skydiving") {
    body = <SkydivingView log={await getMySkydives()} todayStr={todayStr} />;
  } else if (skill) {
    body = <SkillView skillKey={skill} results={await getMyLevelResults()} todayStr={todayStr} />;
  } else if (area || lift || key === "strength" || key === "muscular") {
    const props = { lifts: await getMyLifts(), todayStr };
    body = area ? (
      <AreaView area={area.key} {...props} />
    ) : lift ? (
      <LiftView lift={lift} {...props} />
    ) : key === "strength" ? (
      <StrengthView {...props} results={await getMyLevelResults()} />
    ) : (
      <EnduranceView {...props} results={await getMyLevelResults()} />
    );
  } else if (ability) {
    body = <AbilityView abilityKey={ability.key} results={await getMyLevelResults()} todayStr={todayStr} />;
  } else {
    const [results, lifts] = await Promise.all([getMyLevelResults(), getMyLifts()]);
    body = <FitnessView results={results} lifts={lifts} todayStr={todayStr} />;
  }
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-4 bg-white p-6 pb-28 dark:bg-zinc-950">
      <div className="flex items-center justify-between gap-3">
        <PendingLink
          href={back.href}
          className="inline-flex min-h-11 items-center text-sm text-zinc-500 hover:underline"
        >
          ← {back.name}
        </PendingLink>
        <div className="flex items-center gap-1">
          {favorites && <FavoriteStar key={key} levelKey={key} favorite={(await favorites).includes(key)} />}
          <NotificationBell />
        </div>
      </div>
      {body}
    </main>
  );
}
