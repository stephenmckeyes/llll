// ---------------------------------------------------------------------------
// /friends/coaches/[coachId] — a verified coach's full public profile:
// photo / bio / price / rating, all their reviews, and the plans they've
// chosen to make public (free previews). Reachable from the Find-a-Coach
// directory; engaging a coach from here goes through the same client-
// disclaimer gate as the directory.
// ---------------------------------------------------------------------------

import { redirect } from "next/navigation";

import {
  getCoachPublicPlans,
  getCoachPublicProfile,
  getCoachReviews,
  getMyCoaches,
} from "@/app/actions/coaches";
import { getAcknowledgments } from "@/app/actions/agreements";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { levelPageName } from "@/lib/domain/coach-specialties";

import { CoachProfileView } from "./coach-profile-view";

export default async function CoachProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ coachId: string }>;
  searchParams: Promise<{ level?: string | string[] }>;
}) {
  const [{ coachId }, { level }] = await Promise.all([params, searchParams]);
  await requireOnboardedUser();

  const coach = await getCoachPublicProfile(coachId);
  // Not a verified / listed coach → nothing public to show.
  if (!coach) redirect("/friends/coaches/find");

  const [reviews, plans, myCoaches, acks] = await Promise.all([
    getCoachReviews(coachId),
    getCoachPublicPlans(coachId),
    getMyCoaches(),
    getAcknowledgments(),
  ]);

  const engaged = myCoaches.some(
    (c) => c.otherUserId === coachId && c.status === "active"
  );

  return (
    <CoachProfileView
      coach={coach}
      reviews={reviews}
      plans={plans}
      engaged={engaged}
      acks={acks}
      back={typeof level === "string" && levelPageName(level) ? `/friends/coaches/find?level=${level}` : "/friends/coaches"}
    />
  );
}
