// ---------------------------------------------------------------------------
// /friends — find people, manage friend requests, see your friends list.
//
// Incoming requests live on /notifications (accept/decline there), but we
// surface a count + link here too. Sharing rhythms with friends builds on
// this page in a follow-up.
// ---------------------------------------------------------------------------

import Link from "next/link";

import { getSocialOverview, type SocialEntry } from "@/app/actions/friends";
import { getUnreadCounts } from "@/app/actions/messages";
import { getFriendDailyTotals } from "@/app/actions/sharing";
import { Avatar } from "@/app/_components/avatar";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { ShareLinkButton } from "@/app/_components/share-link";

import { AskForHelpButton } from "./ask-for-help";
import { CommunityShell } from "./_community-shell";
import { FriendRowButton, FriendSearch } from "./friends-client";
import { FriendsList } from "./friends-list";

function nameOf(e: SocialEntry): string {
  return e.otherDisplayName || (e.otherUsername ? `@${e.otherUsername}` : "Someone");
}

function todayInTimeZone(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default async function FriendsPage() {
  const { supabase, user, profile } = await requireOnboardedUser();
  const [entries, unread, { data: activityRows }, { data: shareRows }] =
    await Promise.all([
      getSocialOverview(),
      getUnreadCounts(),
      supabase
        .from("activities")
        .select("id, name")
        .is("archived_at", null)
        .order("name", { ascending: true }),
      // Existing shares so the Ask-for-help modal can highlight which
      // friends will get auto-shared when they're picked.
      supabase
        .from("activity_shares")
        .select("activity_id, shared_with_id")
        .eq("owner_id", user.id),
    ]);

  const friends = entries.filter((e) => e.status === "accepted");

  // Today's shared daily total (#/#) per friend who shared it — aggregate
  // counts only (migration 0079). One per friend; absent friends simply have
  // no entry. Degrades to empty if 0079 isn't applied.
  const todayStr = todayInTimeZone(profile?.timezone ?? "UTC");
  const totalPairs = await Promise.all(
    friends.map(async (f) => {
      const rows = await getFriendDailyTotals(f.otherId, todayStr, todayStr);
      return [f.otherId, rows[0] ?? null] as const;
    })
  );
  const todayTotals: Record<string, { completed: number; total: number }> = {};
  for (const [id, row] of totalPairs) {
    if (row) todayTotals[id] = { completed: row.completed, total: row.total };
  }

  const outgoing = entries.filter(
    (e) => e.status === "pending" && e.direction === "outgoing"
  );
  const incomingCount = entries.filter(
    (e) => e.status === "pending" && e.direction === "incoming"
  ).length;

  const myActivities = (
    (activityRows ?? []) as Array<{ id: string; name: string }>
  ).map((a) => ({ id: a.id, name: a.name }));
  const friendOptions = friends.map((f) => ({
    id: f.otherId,
    name: nameOf(f),
  }));

  // Build a friendId → activityId[] map from the flat share rows. The
  // Ask-for-help modal rebuilds each into a Set client-side; we can't
  // send Sets across the RSC boundary. This feeds the "N of your
  // selected friends don't have this shared yet" auto-share note.
  const sharedActivityIdsByFriendId: Record<string, string[]> = {};
  for (const s of (shareRows ?? []) as Array<{
    activity_id: string;
    shared_with_id: string;
  }>) {
    (sharedActivityIdsByFriendId[s.shared_with_id] ??= []).push(s.activity_id);
  }

  return (
    <CommunityShell active="friends">
      {incomingCount > 0 && (
        <Link
          href="/notifications"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          You have {incomingCount} friend request
          {incomingCount === 1 ? "" : "s"}. Review in Notifications
        </Link>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Add a friend</h2>
        <FriendSearch />
        <ShareLinkButton
          kind="friend"
          className="min-h-11 rounded-md border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Invite someone who isn&rsquo;t on Mission yet
        </ShareLinkButton>
        {friends.length > 0 ? (
          <AskForHelpButton
            friends={friendOptions}
            activities={myActivities}
            sharedActivityIdsByFriendId={sharedActivityIdsByFriendId}
          />
        ) : (
          <p className="text-sm text-zinc-500">
            Friends can find you by your username, set in Settings → Account.
          </p>
        )}
      </section>

      {friends.length > 0 && <FriendsList friends={friends} unread={unread} todayTotals={todayTotals} />}

      {/* Sent (pending) requests */}
      {outgoing.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">
            Sent requests ({outgoing.length})
          </h2>
          <ul className="flex flex-col gap-2">
            {outgoing.map((f) => (
              <li
                key={f.friendshipId}
                className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <Avatar id={f.otherId} name={nameOf(f)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{nameOf(f)}</p>
                  <p className="truncate text-xs text-zinc-500">Pending…</p>
                </div>
                <FriendRowButton friendshipId={f.friendshipId} label="Cancel" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </CommunityShell>
  );
}
