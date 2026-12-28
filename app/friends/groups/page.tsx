// ---------------------------------------------------------------------------
// /friends/groups — every group you're in, private or public.
// ---------------------------------------------------------------------------

import {
  getCommunity,
  getCommunityActivityBundle,
  listMyCommunities,
} from "@/app/actions/communities";
import { getAcknowledgments } from "@/app/actions/agreements";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { CommunityShell } from "../_community-shell";
import { CommunityTab } from "../_community-tab";

export default async function GroupsTabPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOnboardedUser();
  const params = await searchParams;
  const rawId = params.id;
  const id = typeof rawId === "string" ? rawId : null;

  const communities = await listMyCommunities();
  // Fall back to the first community when ?id is missing or stale (the
  // client mirrors the same rule and nudges the URL to match).
  const effectiveId =
    id && communities.some((c) => c.id === id)
      ? id
      : (communities[0]?.id ?? null);
  const [detail, bundle, acks] = effectiveId
    ? await Promise.all([
        getCommunity(effectiveId),
        getCommunityActivityBundle(effectiveId),
        getAcknowledgments(),
      ])
    : [null, null, await getAcknowledgments()];

  return (
    <CommunityShell active="groups">
      <CommunityTab
        communities={communities}
        detail={detail}
        bundle={bundle}
        acks={acks}
      />
    </CommunityShell>
  );
}
