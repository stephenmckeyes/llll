// ---------------------------------------------------------------------------
// /friends/invitations — Community → Invitations tab (migration 0084).
//
// Invitations are activities a person or a community posts to invite friends,
// a community's members, nearby people, or anyone to join them. Viewers filter
// what's available to them and add an invitation to their own calendar (with
// reminders). "Nearby" ones reach people whose saved city is within range.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import {
  getAvailableInvitations,
  getMyInvitationCommunities,
} from "@/app/actions/invitations";
import { buildTagMap } from "@/lib/domain/tags";
import { readHomeCity } from "@/lib/supabase/home-city";

import { CommunityShell } from "../_community-shell";
import { InvitationsTab } from "./invitations-tab";

export default async function InvitationsPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string | string[] }>;
}) {
  const { open } = await searchParams;
  const { supabase, user } = await requireOnboardedUser();

  const [invitations, communities, { data: tagRows }, city] = await Promise.all([
    getAvailableInvitations(),
    getMyInvitationCommunities(),
    supabase.from("tags").select("id, name, color").is("archived_at", null),
    readHomeCity(),
  ]);

  const tagMap = buildTagMap(
    (tagRows ?? []) as Array<{ id: string; name: string; color: string }>
  );

  return (
    <CommunityShell active="invitations">
      <InvitationsTab
        viewerId={user.id}
        initialCity={city}
        initialInvitations={invitations}
        communities={communities}
        tagMap={tagMap}
        initialOpenId={typeof open === "string" ? open : null}
      />
    </CommunityShell>
  );
}
