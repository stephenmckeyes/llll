// /levels/<ability> and /levels/<skill>. A skill opened from an ability goes
// back to it (?from=).

import { notFound } from "next/navigation";

import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { abilityFor } from "@/lib/domain/abilities";
import { isSkillKey } from "@/lib/domain/levels";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { AbilityView } from "../ability-view";
import { SkillView } from "../skill-view";

export default async function LevelPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const [{ key }, { from }] = await Promise.all([params, searchParams]);
  const ability = abilityFor(key);
  if (!ability && !isSkillKey(key)) notFound();
  const { profile } = await requireOnboardedUser();
  const [results, favorites] = await Promise.all([
    getMyLevelResults(),
    ability ? Promise.resolve([]) : getFavoriteSkills(),
  ]);
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);
  const parent = !ability && typeof from === "string" ? abilityFor(from) : null;
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-4 bg-white p-6 pb-28 dark:bg-zinc-950">
      <div className="flex items-center justify-between gap-3">
        <PendingLink
          href={parent ? `/levels/${parent.key}` : "/levels"}
          className="inline-flex min-h-11 items-center text-sm text-zinc-500 hover:underline"
        >
          ← {parent ? parent.name : "Levels"}
        </PendingLink>
        <NotificationBell />
      </div>
      {ability ? (
        <AbilityView abilityKey={ability.key} results={results} todayStr={todayStr} />
      ) : (
        isSkillKey(key) && (
          <SkillView
            skillKey={key}
            results={results}
            favorite={favorites.includes(key)}
            todayStr={todayStr}
          />
        )
      )}
    </main>
  );
}
