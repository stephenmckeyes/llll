// Everything under /levels: fitness, sleep, nutrition, an ability or a skill.
// A skill opened from an ability goes back to it (?from=).

import { notFound } from "next/navigation";

import { getHealth } from "@/app/actions/health";
import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { abilityFor } from "@/lib/domain/abilities";
import { healthFor } from "@/lib/domain/health";
import { isSkillKey } from "@/lib/domain/levels";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { AbilityView } from "../ability-view";
import { FitnessView } from "../fitness-view";
import { NutritionView } from "../nutrition-view";
import { SkillView } from "../skill-view";
import { SleepView } from "../sleep-view";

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
  if (!ability && !health && !skill && key !== "fitness") notFound();
  const { profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);

  let back = { href: "/levels", name: "Levels" };
  if (ability) back = { href: "/levels/fitness", name: "Fitness" };
  const parent = skill && typeof from === "string" ? abilityFor(from) : null;
  if (parent) back = { href: `/levels/${parent.key}`, name: parent.name };

  let body: React.ReactNode;
  if (health) {
    const data = await getHealth(todayStr);
    body =
      health.key === "sleep" ? (
        <SleepView data={data} todayStr={todayStr} />
      ) : (
        <NutritionView data={data} todayStr={todayStr} />
      );
  } else if (skill) {
    const [results, favorites] = await Promise.all([getMyLevelResults(), getFavoriteSkills()]);
    body = (
      <SkillView skillKey={skill} results={results} favorite={favorites.includes(skill)} todayStr={todayStr} />
    );
  } else {
    const results = await getMyLevelResults();
    body = ability ? (
      <AbilityView abilityKey={ability.key} results={results} todayStr={todayStr} />
    ) : (
      <FitnessView results={results} todayStr={todayStr} />
    );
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
        <NotificationBell />
      </div>
      {body}
    </main>
  );
}
