// ---------------------------------------------------------------------------
// /adventures — the Adventures tab (migration 0096): a catalog of specific
// outings ("Climb X", "Run Z trail", "Sunset at X") to browse as a list or on
// a map, add to your calendar, mark done, and review. Anyone can submit; an
// admin approves before it's public. See AdventuresView.
// ---------------------------------------------------------------------------

import { getAdventureCatalog } from "@/app/actions/adventures";
import { getMyCertificates, getMyGear, getMySteps } from "@/app/actions/kit";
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
import { ADVENTURE_CATEGORIES } from "@/lib/domain/adventures";
import { FormPartsProvider } from "@/app/_components/form-parts-context";
import { parseFormParts } from "@/lib/domain/form-parts";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { readHomeCity } from "@/lib/supabase/home-city";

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
  searchParams: Promise<Record<"open" | "type" | "fit" | "gear", string | string[] | undefined>>;
}) {
  const { open, type, fit, gear: gearFilter } = await searchParams;
  const { profile } = await requireOnboardedUser();
  const todayStr = todayIn((profile as { timezone?: string | null }).timezone ?? "UTC");
  const [catalog, tagMap, communities, results, terrain, invitations, gear, certificates, steps, city] = await Promise.all([
    getAdventureCatalog(),
    getMyInvitationTagMap(),
    getMyInvitationCommunities(),
    getMyLevelResults(),
    getTerrainBundle(),
    getAvailableInvitations(),
    getMyGear(),
    getMyCertificates(),
    getMySteps(),
    readHomeCity(),
  ]);
  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <FormPartsProvider parts={parseFormParts(profile.add_activity_fields)}>
      <AdventuresView
        bell={<NotificationBell />}
        catalog={catalog}
        fitness={fitnessFrom(results, todayStr, steps)}
        initialCity={city}
        gear={gear}
        certificates={certificates}
        biggestDay={biggestDay(results, todayStr)}
        terrain={terrain}
        communities={communities}
        invitations={openInvitations(invitations, todayStr)}
        initialOpenId={typeof open === "string" ? open : null}
        initialCategory={ADVENTURE_CATEGORIES.find((c) => c === type) ?? ""}
        initialFit={fit === "mine"}
        initialMyGear={gearFilter === "mine"}
        tagMap={tagMap}
        todayStr={todayStr}
      />
      </FormPartsProvider>
    </main>
  );
}
