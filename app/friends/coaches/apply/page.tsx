// ---------------------------------------------------------------------------
// /friends/coaches/apply — becoming a coach, and being one.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { getAcknowledgments } from "@/app/actions/agreements";
import { getMyCoachPlans, getMyCoachProfile } from "@/app/actions/coaches";

import { ApplyCoachView } from "./apply-view";

export default async function ApplyCoachPage() {
  const { supabase, user } = await requireOnboardedUser();
  const [{ data: person },
    myProfile, acks] = await Promise.all([
    supabase.from("profiles").select("display_name, username").eq("id", user.id).maybeSingle(),
    getMyCoachProfile(),
    getAcknowledgments(),
  ]);
  // The plan library only matters once you're a coach (applied).
  const plans = myProfile ? await getMyCoachPlans() : [];

  const me = person as { display_name: string | null; username: string | null } | null;
  return <ApplyCoachView me={{ userId: user.id, displayName: me?.display_name ?? null, username: me?.username ?? null }} myProfile={myProfile} acks={acks} plans={plans} />;
}
