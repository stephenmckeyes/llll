"use client";

// ---------------------------------------------------------------------------
// CommunityInvitations — a community page's "Invitations" tab. Loads the
// viewer's available invitations client-side (the community shell is a
// client component) and renders the real InvitationsTab scoped to this
// community: only invitations hosted by or posted to it, and "+ New
// invitation" defaults to it.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";

import { getMyCity } from "@/app/actions/city";
import {
  getAvailableInvitations,
  getMyInvitationCommunities,
  getMyInvitationTagMap,
} from "@/app/actions/invitations";
import type { City } from "@/lib/domain/city";
import type { Invitation, InvitationCommunity } from "@/lib/domain/invitations";
import type { TagMap } from "@/lib/domain/tags";

import { InvitationsTab } from "./invitations-tab";

type Loaded = {
  invitations: Invitation[];
  communities: InvitationCommunity[];
  tagMap: TagMap;
  city: City | null;
};

export function CommunityInvitations({
  viewerId,
  communityId,
  communityName,
}: {
  viewerId: string;
  communityId: string;
  communityName: string;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getAvailableInvitations(),
      getMyInvitationCommunities(),
      getMyInvitationTagMap(),
      getMyCity(),
    ])
      .then(([invitations, communities, tagMap, city]) => {
        if (!cancelled) setData({ invitations, communities, tagMap, city });
      })
      .catch((e: unknown) => {
        if (!cancelled) setError((e as Error).message || "Couldn't load invitations.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        {error}
      </p>
    );
  }
  if (!data) {
    return (
      <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
        Loading&hellip;
      </p>
    );
  }
  return (
    <InvitationsTab
      viewerId={viewerId}
      initialCity={data.city}
      initialInvitations={data.invitations}
      communities={data.communities}
      tagMap={data.tagMap}
      scope={{ communityId, communityName }}
    />
  );
}
