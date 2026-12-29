// ---------------------------------------------------------------------------
// /notifications — everything waiting for you, most urgent first. A section with
// nothing in it isn't shown; when all are empty the page says so once. Overdue
// days are grouped by activity and link to the oldest one.
// ---------------------------------------------------------------------------

import { startOfWeek, format } from "date-fns";
import Link from "next/link";

import {
  getIncomingJoinRequests,
  getMyAutoAddEvents,
  getMyPendingInvites,
  getMyRequestOutcomes,
} from "@/app/actions/communities";
import { getUnacknowledgedConflictsForDate } from "@/app/actions/conflicts";
import { getPendingCoachApplications } from "@/app/actions/coaches";
import { getPendingAdventureCount } from "@/app/actions/adventures";
import {
  getMyInvitationActivityNotices,
  getMyInvitationChangeNotices,
} from "@/app/actions/invitations";
import { getSocialOverview, type SocialEntry } from "@/app/actions/friends";
import { getUnreadCounts } from "@/app/actions/messages";
import { getMyCertificates } from "@/app/actions/kit";
import { getStaleLevels } from "@/app/actions/levels";
import { getNewReviews } from "@/app/actions/reviews";
import { getSharedInstancesWithMe, getSharedWithMe } from "@/app/actions/sharing";
import { getWatches } from "@/app/actions/watches";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { toRenew } from "@/lib/domain/kit";
import { groupOverdue, oldUnlabeled, type PendingRow } from "@/lib/domain/unlabeled";
import type { Rhythm } from "@/lib/validators/rhythm";

import { PendingLink } from "@/app/_components/pending-link";

import { buildFriendActivityNotifications } from "./friend-activity";
import { CommunityAutoAdd } from "./community-auto-add";
import { CommunityInvites } from "./community-invites";
import { CommunityJoinRequests } from "./community-join-requests";
import { CoachApplicationsNotifications } from "./coach-applications";
import { CommunityRequestOutcomes } from "./community-request-outcomes";
import { ConflictsList } from "./conflicts-list";
import { FriendActivityNotifications } from "./friend-activity-notifications";
import { InvitationActivity } from "./invitation-activity";
import { InvitationChanges } from "./invitation-changes";
import { NewReviews } from "./new-reviews";
import { CertificatesDue } from "./certificates-due";
import { StaleLevels } from "./stale-levels";
import { RequestActions } from "./request-actions";
import { SharedNotifications } from "./shared-notifications";
import { StartFresh } from "./start-fresh";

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

function formatDmy(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default async function NotificationsPage() {
  const { supabase, user, profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone(profile.timezone ?? "UTC");

  // Window for watch reminders: 7 days back covers the "each" feed and the
  // current week-so-far (which starts at most 6 days ago).
  const weekStart = format(
    startOfWeek(new Date(`${todayStr}T00:00:00`), { weekStartsOn: 1 }),
    "yyyy-MM-dd"
  );
  const from = (() => {
    const d = new Date(`${todayStr}T00:00:00`);
    d.setDate(d.getDate() - 7);
    return format(d, "yyyy-MM-dd");
  })();

  const [
    entries,
    shares,
    watches,
    sharedInstances,
    unread,
    conflicts,
    invites,
    joinRequests,
    requestOutcomes,
    autoAddEvents,
    coachApplications,
    invitationNotices,
    invitationActivity,
    adventuresToReview,
    newReviews,
    staleLevels,
    certificates,
  ] = await Promise.all([
    getSocialOverview(),
    getSharedWithMe(),
    getWatches(),
    getSharedInstancesWithMe(from, todayStr),
    getUnreadCounts(),
    getUnacknowledgedConflictsForDate(todayStr),
    getMyPendingInvites(),
    getIncomingJoinRequests(),
    getMyRequestOutcomes(),
    getMyAutoAddEvents(),
    // Admin-gated — [] for non-admins.
    getPendingCoachApplications(),
    getMyInvitationChangeNotices(),
    getMyInvitationActivityNotices(),
    // Admin-only in effect: non-admins only see their own (excluded).
    getPendingAdventureCount(),
    getNewReviews(),
    getStaleLevels(),
    getMyCertificates(),
  ]);
  const incoming = entries.filter(
    (e) => e.status === "pending" && e.direction === "incoming"
  );

  // Unread DMs grouped by sender → "X messaged you" notes. Names come from
  // the social overview (we only ever get messages from accepted friends).
  const nameById = new Map(
    entries.map((e) => [
      e.otherId,
      e.otherDisplayName ||
        (e.otherUsername ? `@${e.otherUsername}` : "A friend"),
    ])
  );
  const messageNotes = Object.entries(unread)
    .map(([senderId, count]) => ({
      senderId,
      count,
      name: nameById.get(senderId) ?? "A friend",
    }))
    .sort((a, b) => b.count - a.count);

  // Live "Friend activity" reminders from the activities the user watches.
  const sharedById = new Map(shares.map((s) => [s.activityId, s]));
  const friendNotes = buildFriendActivityNotifications({
    watches,
    sharedById,
    instances: sharedInstances,
    todayStr,
    weekStart,
  });

  // Reminders = past-due pending instances on active activities. Two-step
  // query (active activity ids, then their overdue pending instances) for
  // the same reliability reason fetchIncompleteInfo uses on the dashboard.
  const { data: activeRows } = await supabase
    .from("activities")
    .select("id, name, rhythm")
    .is("archived_at", null)
    // Only Mark-Complete activities nag as overdue reminders — Auto-Complete/
    // Both resolve themselves once past (migration 0065).
    .or("completion_mode.is.null,completion_mode.eq.mark");
  const active = (activeRows ?? []) as Array<{
    id: string;
    name: string;
    rhythm: Rhythm;
  }>;
  const idToName = new Map(active.map((a) => [a.id, a.name]));
  const idToRhythm = new Map(active.map((a) => [a.id, a.rhythm]));

  let pending: PendingRow[] = [];
  if (idToName.size > 0) {
    const { data } = await supabase
      .from("activity_instances")
      .select("id, activity_id, scheduled_for")
      .in("activity_id", Array.from(idToName.keys()))
      .eq("status", "pending")
      .lt("scheduled_for", todayStr)
      .order("scheduled_for", { ascending: false })
      .limit(1000);
    pending = (data ?? []) as PendingRow[];
  }
  const overdue = groupOverdue(pending, idToRhythm, todayStr);
  const old = oldUnlabeled(pending, idToRhythm, todayStr).length;

  void user;

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-8 bg-white p-6 dark:bg-zinc-950">
      <header className="flex flex-col gap-1">
        <PendingLink
          href="/"
          className="inline-flex items-center text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          ← Mission
        </PendingLink>
        <h1 className="text-3xl font-semibold tracking-tight">Notifications</h1>
      </header>

      <div className="flex flex-col gap-8">
        <p className="hidden rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 only:block dark:border-zinc-700">
          You&rsquo;re all caught up.
        </p>

        {/* 0. Timeline conflicts — high urgency; surfaced first so users
            who haven't opened Timeline today still see them. Persist
            server-side via conflict_acknowledgements (migration 0036). */}
        <ConflictsList conflicts={conflicts} />

        {/* 1. Social */}
        {incoming.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Friend requests ({incoming.length})
            </h2>
            <ul className="flex flex-col gap-2">
              {incoming.map((r) => (
                <li
                  key={r.friendshipId}
                  className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{nameOf(r)}</p>
                    {r.otherUsername && (
                      <p className="truncate text-xs text-zinc-500">
                        @{r.otherUsername} wants to be friends
                      </p>
                    )}
                  </div>
                  <RequestActions friendshipId={r.friendshipId} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 1a. Finished reviews you haven't opened (0103) */}
        <NewReviews reviews={newReviews} />

        {/* 1a. Levels with no new result for a while (0110) */}
        <StaleLevels levels={staleLevels} />

        {/* 1a. Certificates running out (0123) */}
        <CertificatesDue due={toRenew(certificates, todayStr)} todayStr={todayStr} />

        {/* 1a. Invitations you joined that the host changed / cancelled (0086) */}
        <InvitationChanges notices={invitationNotices} />

        {/* 1a. New invitations for you + joins/leaves on yours (0088) */}
        <InvitationActivity notices={invitationActivity} />

        {/* 1a. Community invites (to you) */}
        <CommunityInvites invites={invites} />

        {/* 1a. Coach applications (admin-only review queue) */}
        <CoachApplicationsNotifications pending={coachApplications} />

        {/* 1a. Adventure submissions waiting for approval (admin, 0096) */}
        {adventuresToReview > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Adventures to review ({adventuresToReview})
            </h2>
            <Link
              href="/adventures"
              className="rounded-md border border-zinc-200 px-4 py-3 text-sm hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
            >
              {adventuresToReview === 1 ? "1 submission or report is" : `${adventuresToReview} submissions and reports are`}{" "}
              waiting for you → Review in Adventures
            </Link>
          </section>
        )}

        {/* 1a. Community join requests (to communities you lead) */}
        <CommunityJoinRequests requests={joinRequests} />

        {/* 1a. Community request updates (outcomes of requests you sent) */}
        <CommunityRequestOutcomes outcomes={requestOutcomes} />

        {/* 1a. Auto-added activities (opt-in notices) */}
        <CommunityAutoAdd events={autoAddEvents} />

        {/* 1a. Messages */}
        {messageNotes.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Messages ({messageNotes.length})
            </h2>
            <ul className="flex flex-col gap-2">
              {messageNotes.map((m) => (
                <li key={m.senderId}>
                  <Link
                    href={`/friends/${m.senderId}/chat`}
                    className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-4 py-3 text-sm transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{m.name}</span> sent you{" "}
                      {m.count} message{m.count === 1 ? "" : "s"}
                    </span>
                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white">
                      {m.count > 99 ? "99+" : m.count}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 1b. Shared with you */}
        <SharedNotifications shares={shares} />

        {/* 1c. Friend activity (watched rhythms) */}
        <FriendActivityNotifications notes={friendNotes} />

        {/* 2. Reminders */}
        {overdue.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Unlabeled ({overdue.length})
            </h2>
            <ul className="flex flex-col gap-2">
              {overdue.map((o) => (
                <li key={o.activityId}>
                  <Link
                    href={`/?view=day&date=${o.oldest}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-4 py-3 text-sm transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
                  >
                    <span className="min-w-0 truncate font-medium">
                      {idToName.get(o.activityId) ?? "Activity"}
                    </span>
                    <span className="shrink-0 text-xs text-zinc-500">
                      {o.count === 1 ? formatDmy(o.oldest) : `${o.count} days, since ${formatDmy(o.oldest)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {old > 0 && <StartFresh count={old} />}
          </section>
        )}
      </div>
    </main>
  );
}
