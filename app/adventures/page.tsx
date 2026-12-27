// ---------------------------------------------------------------------------
// /adventures — the Adventures tab (migration 0096): a catalog of specific
// outings ("Climb X", "Run Z trail", "Sunset at X") to browse as a list or on
// a map, add to your calendar, mark done, and review. Anyone can submit; an
// admin approves before it's public. See AdventuresView.
// ---------------------------------------------------------------------------

import { getAdventureCatalog } from "@/app/actions/adventures";
import { getMyLevelResults } from "@/app/actions/levels";
import { getTerrainBundle } from "@/app/actions/terrain";
import {
  getAvailableInvitations,
  getMyInvitationCommunities,
  getMyInvitationTagMap,
} from "@/app/actions/invitations";
import { NotificationBell } from "@/app/_components/notification-bell";
import { openInvitations } from "@/lib/domain/invitations";
import { biggestDay, fitnessFrom } from "@/lib/domain/levels";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { AdventuresView } from "./adventures-view";

function todayIn(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default async function AdventuresPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string | string[] }>;
}) {
  const { open } = await searchParams;
  const { profile } = await requireOnboardedUser();
  const todayStr = todayIn((profile as { timezone?: string | null }).timezone ?? "UTC");
  const [catalog, tagMap, communities, results, terrain, invitations] = await Promise.all([
    getAdventureCatalog(),
    getMyInvitationTagMap(),
    getMyInvitationCommunities(),
    getMyLevelResults(),
    getTerrainBundle(),
    // "Nearby"-only ones need a location, which this tab never sends.
    getAvailableInvitations(null),
  ]);
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Adventures</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Specific outings to go do — find them nearby, add them to your calendar.
          </p>
        </div>
        <NotificationBell />
      </header>
      <AdventuresView
        catalog={catalog}
        fitness={fitnessFrom(results, todayStr)}
        biggestDay={biggestDay(results, todayStr)}
        terrain={terrain}
        communities={communities}
        invitations={openInvitations(invitations, todayStr)}
        initialOpenId={typeof open === "string" ? open : null}
        tagMap={tagMap}
        todayStr={todayStr}
      />
    </main>
  );
}
