// /mission — what you're getting ready for: how far along, this week, and the one next thing
// to do. ?id=<mission> opens that one when there are several. Private.

import { redirect } from "next/navigation";

import { getSocialOverview } from "@/app/actions/friends";
import { getMyMissions } from "@/app/actions/missions";
import { BackButton } from "@/app/_components/back-button";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { MissionDetail } from "./mission-detail";

export default async function MissionPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const [{ profile }, { id }] = await Promise.all([requireOnboardedUser(), searchParams]);
  const today = todayInTimeZone(profile.timezone);
  const [missions, social] = await Promise.all([getMyMissions(today), getSocialOverview()]);
  if (missions.length === 0) redirect("/mission/new");
  const open = missions.find((m) => m.id === id) ?? missions.find((m) => !m.doneOn) ?? missions[0];
  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <div className="flex items-center justify-between gap-3">
        <BackButton href="/" label="Calendar" />
        <PendingLink href="/mission/new?from=mission" className="inline-flex min-h-11 items-center rounded-md border border-zinc-300 px-3 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
          + Another mission
        </PendingLink>
      </div>
      {missions.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="Your missions">
          {missions.map((m) => (
            <PendingLink
              key={m.id}
              href={`/mission?id=${m.id}`}
              className={`max-w-full truncate rounded-full border px-3 py-1.5 text-sm font-medium ${
                m.id === open.id
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              {m.name}
            </PendingLink>
          ))}
        </nav>
      )}
      <MissionDetail
        key={open.id}
        mission={open}
        today={today}
        friends={social.filter((s) => s.status === "accepted").map((s) => ({ id: s.otherId, name: s.otherDisplayName || s.otherUsername || "A friend" }))}
      />
    </main>
  );
}
