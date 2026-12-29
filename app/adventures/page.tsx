// ---------------------------------------------------------------------------
// /adventures — the Adventures tab (migration 0096): a catalog of specific
// outings ("Climb X", "Run Z trail", "Sunset at X") to browse as a list or on
// a map, add to your calendar, mark done, and review. Anyone can submit; an
// admin approves before it's public. See AdventuresView.
// ---------------------------------------------------------------------------

import { getAdventureCatalog } from "@/app/actions/adventures";
import { getMyLevelResults } from "@/app/actions/levels";
import { getMySkydives } from "@/app/actions/skydiving";
import { getTerrainBundle } from "@/app/actions/terrain";
import {
  getAvailableInvitations,
  getMyInvitationCommunities,
  getMyInvitationTagMap,
} from "@/app/actions/invitations";
import { NotificationBell } from "@/app/_components/notification-bell";
import { openInvitations } from "@/lib/domain/invitations";
import { biggestDay, fitnessFrom } from "@/lib/domain/levels";
import { ADVENTURE_CATEGORIES } from "@/lib/domain/adventures";
import { skydiveRecord } from "@/lib/domain/skydiving";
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
  searchParams: Promise<{ open?: string | string[]; type?: string | string[] }>;
}) {
  const { open, type } = await searchParams;
  const { profile } = await requireOnboardedUser();
  const todayStr = todayIn((profile as { timezone?: string | null }).timezone ?? "UTC");
  const [catalog, tagMap, communities, results, terrain, invitations, skydives] = await Promise.all([
    getAdventureCatalog(),
    getMyInvitationTagMap(),
    getMyInvitationCommunities(),
    getMyLevelResults(),
    getTerrainBundle(),
    // "Nearby"-only ones need a location, which this tab never sends.
    getAvailableInvitations(null),
    getMySkydives(),
  ]);
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <AdventuresView
        bell={<NotificationBell />}
        catalog={catalog}
        fitness={fitnessFrom(results, todayStr)}
        skydiving={skydiveRecord(skydives)}
        biggestDay={biggestDay(results, todayStr)}
        terrain={terrain}
        communities={communities}
        invitations={openInvitations(invitations, todayStr)}
        initialOpenId={typeof open === "string" ? open : null}
        initialCategory={ADVENTURE_CATEGORIES.find((c) => c === type) ?? ""}
        tagMap={tagMap}
        todayStr={todayStr}
      />
    </main>
  );
}
