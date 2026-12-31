// ---------------------------------------------------------------------------
// /friends/coaches — the Coaches tab: your coaches and clients, everyone listed,
// and the way to becoming one. A platform admin reviews applications here too.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { getAcknowledgments } from "@/app/actions/agreements";
import {
  getCoachDirectory,
  getMyClients,
  getMyCoachPlanOffers,
  getMyCoachProfile,
  getMyCoaches,
  getPendingCoachApplications,
  isCurrentUserAdmin,
} from "@/app/actions/coaches";

import { CommunityShell } from "../_community-shell";
import { CoachesTab } from "./coaches-tab";

export default async function CoachesTabPage() {
  await requireOnboardedUser();

  const isAdmin = await isCurrentUserAdmin();
  const [directory, myProfile, pending, myCoaches, myClients, offers, acks] =
    await Promise.all([
      getCoachDirectory(),
      getMyCoachProfile(),
      isAdmin ? getPendingCoachApplications() : Promise.resolve([]),
      getMyCoaches(),
      getMyClients(),
      getMyCoachPlanOffers("pending"),
      getAcknowledgments(),
    ]);

  return (
    <CommunityShell active="coaches">
      <CoachesTab
        directory={directory}
        myProfile={myProfile}
        isAdmin={isAdmin}
        pending={pending}
        myCoaches={myCoaches}
        myClients={myClients}
        offers={offers}
        acks={acks}
      />
    </CommunityShell>
  );
}
