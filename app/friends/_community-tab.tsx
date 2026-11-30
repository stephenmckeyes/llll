"use client";

// ---------------------------------------------------------------------------
// CommunityTab — the shared body of /friends/groups, /friends/clubs, and
// /friends/guilds. Same UI shape for all three kinds; per-type nuances
// (which visibilities / join policies are allowed) come from the shared
// helpers in lib/domain/community.ts, and per-type COPY is passed in.
//
// Layout (top → bottom):
//   1. Row: dropdown to pick which community · [+ New] button.
//   2. Body: the selected community's overall page (name, description,
//      members, join requests for leadership, leave button for members).
// Empty state (no communities of this kind yet): the create modal takes
// the whole body, plus a big "You have no <kind> yet — create your first
// one" prompt.
//
// Selection is driven by the `?id=<community-id>` URL param so
// deep-links + back/forward work. The server page reads the same param
// to decide what detail to fetch.
// ---------------------------------------------------------------------------

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

import {
  createCommunity,
  createCommunityRank,
  decideJoinRequest,
  deleteCommunityRank,
  findCommunityByHandle,
  getCommunityPreview,
  kickMember,
  leaveCommunity,
  requestJoinCommunity,
  searchPublicCommunities,
  setCommunityChatSettings,
  setCommunityJoinPolicy,
  setCommunityOutsiderVisibility,
  setCommunityPageLayout,
  setCommunityPublicCalendar,
  setCommunityShowMembers,
  setCommunityVisibility,
  setMemberRole,
  updateCommunityRank,
  type CommunityActivityBundle,
  type CommunityChatWhoCanSpeak,
  type CommunityDetail,
  type CommunityPreview,
  type CommunitySummary,
  type DiscoveredCommunity,
} from "@/app/actions/communities";
import {
  ALLOWED_JOIN_POLICIES,
  ALLOWED_VISIBILITIES,
  COMMUNITY_PERMISSION_KEYS,
  COMMUNITY_PERMISSION_META,
  DEFAULT_PAGE_LAYOUT,
  hasAnyManagementPermission,
  isLeadership,
  KIND_LABEL,
  MEMBER_TABS,
  NO_PERMISSIONS,
  rankRoleValue,
  type CommunityJoinPolicy,
  type CommunityKind,
  type CommunityMemberTab,
  type CommunityPermission,
  type CommunityPermissions,
  type CommunityRank,
  type CommunityVisibility,
} from "@/lib/domain/community";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { TermsModal } from "@/app/_components/agreement-prompts";
import { COMMUNITY_CONDUCT_TERMS, needsAck } from "@/lib/domain/agreements";

import { CommunityChat } from "./_community-chat";
import { CommunityOwnedCalendar } from "./_community-calendar";
import {
  CommunityHomeEditor,
  CommunityHomeWidgets,
} from "./_community-home";
import { InviteCombobox } from "./_invite-combobox";
import { CommunityInvitations } from "./invitations/community-invitations";

// Per-type copy — kept here so every page passes the same props and
// deltas are one edit.
const KIND_COPY: Record<
  CommunityKind,
  { emptyHeadline: string; emptyBody: string }
> = {
  group: {
    emptyHeadline: "No groups yet",
    emptyBody:
      "Groups are private circles of friends. Create one and invite people, or ask a friend for their group's handle to request to join.",
  },
  club: {
    emptyHeadline: "No clubs yet",
    emptyBody:
      "Clubs are publicly discoverable. Create one that anyone can find, or wait for the club-discovery page to ship and browse existing ones.",
  },
  guild: {
    emptyHeadline: "No guilds yet",
    emptyBody:
      "Guilds pair shared activities with skill / adventure progression. Create one to organize learners around a specific pursuit.",
  },
};

export function CommunityTab({
  kind,
  communities,
  detail,
  bundle,
  acks = {},
}: {
  kind: CommunityKind;
  communities: CommunitySummary[];
  detail: CommunityDetail | null;
  /** Shared-activities data for the selected community (null until one is
   *  selected / loaded). */
  bundle: CommunityActivityBundle | null;
  /** The caller's acknowledgments, for gating create behind the community
   *  conduct agreement (migration 0077). */
  acks?: Record<string, number>;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  // Gate the first community creation behind the conduct agreement.
  const [conductAccepted, setConductAccepted] = useState(
    !needsAck(acks, COMMUNITY_CONDUCT_TERMS)
  );
  const [showConduct, setShowConduct] = useState(false);
  function openCreate() {
    if (!conductAccepted) setShowConduct(true);
    else setCreating(true);
  }

  const activeId = params.get("id");

  // If the URL has ?id but that community isn't in our list (bad link,
  // just-left, etc.), the parent renders detail=null. Fall back to the
  // first one silently — the dropdown will show the correct selection.
  const effectiveId = useMemo(() => {
    if (activeId && communities.some((c) => c.id === activeId)) return activeId;
    return communities[0]?.id ?? null;
  }, [activeId, communities]);

  // Nudge the URL to match the first community when there's no ?id yet.
  // Purely cosmetic (server already used the same fallback) — keeps the
  // dropdown / URL / detail in lockstep.
  useEffect(() => {
    if (!activeId && effectiveId) {
      const qs = new URLSearchParams(params);
      qs.set("id", effectiveId);
      router.replace(`?${qs.toString()}`, { scroll: false });
    }
  }, [activeId, effectiveId, params, router]);

  function changeSelection(id: string) {
    const qs = new URLSearchParams(params);
    qs.set("id", id);
    router.push(`?${qs.toString()}`, { scroll: false });
  }

  if (communities.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold tracking-tight">
              {KIND_COPY[kind].emptyHeadline}
            </h2>
            <p className="truncate text-xs text-zinc-500">
              {KIND_COPY[kind].emptyBody}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setDiscovering(true)}
              className="inline-flex items-center rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Find
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              + New
            </button>
          </div>
        </div>
        <div className="rounded-md border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          You&rsquo;re not in any {KIND_LABEL[kind].many} yet.
        </div>
        {creating && (
          <CreateCommunityModal
            kind={kind}
            onClose={() => setCreating(false)}
          />
        )}
        {showConduct && (
          <TermsModal
            agreement={COMMUNITY_CONDUCT_TERMS}
            onCancel={() => setShowConduct(false)}
            onAccept={() => {
              setShowConduct(false);
              setConductAccepted(true);
              setCreating(true);
            }}
          />
        )}
        {discovering && (
          <DiscoverModal kind={kind} acks={acks} onClose={() => setDiscovering(false)} />
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 items-center gap-2">
        <select
          value={effectiveId ?? ""}
          onChange={(e) => changeSelection(e.target.value)}
          aria-label={`Pick a ${KIND_LABEL[kind].one}`}
          className="flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          {communities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.myRole && c.myRole !== "member"
                ? ` · ${c.myRole === "leader" ? "leader" : "co-leader"}`
                : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setDiscovering(true)}
          className="inline-flex shrink-0 items-center rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Find
        </button>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex shrink-0 items-center rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          + New
        </button>
      </div>

      {detail ? (
        <CommunityBody detail={detail} bundle={bundle} acks={acks} />
      ) : (
        <div className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Loading&hellip;
        </div>
      )}

      {creating && (
        <CreateCommunityModal
          kind={kind}
          onClose={() => setCreating(false)}
        />
      )}
      {showConduct && (
        <TermsModal
          agreement={COMMUNITY_CONDUCT_TERMS}
          onCancel={() => setShowConduct(false)}
          onAccept={() => {
            setShowConduct(false);
            setConductAccepted(true);
            setCreating(true);
          }}
        />
      )}
      {discovering && (
        <DiscoverModal kind={kind} acks={acks} onClose={() => setDiscovering(false)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Discover (Phase 5) — find a community to join. Public clubs/guilds via
// name/handle search; private groups by exact handle. Joining runs through
// requestJoinCommunity (open → joined, application → requested, invite →
// error).
// ---------------------------------------------------------------------------

function DiscoverModal({
  kind,
  onClose,
  acks = {},
}: {
  kind: CommunityKind;
  onClose: () => void;
  /** For gating the first join behind the community conduct agreement. */
  acks?: Record<string, number>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [conductAccepted, setConductAccepted] = useState(
    !needsAck(acks, COMMUNITY_CONDUCT_TERMS)
  );
  // The community the user is joining once they accept the conduct terms.
  const [pendingJoin, setPendingJoin] = useState<DiscoveredCommunity | null>(null);
  const [results, setResults] = useState<DiscoveredCommunity[]>([]);
  const [searched, setSearched] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [preview, setPreview] = useState<CommunityPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useBodyScrollLock();

  function togglePreview(c: DiscoveredCommunity) {
    if (previewId === c.id) {
      setPreviewId(null);
      setPreview(null);
      return;
    }
    setPreviewId(c.id);
    setPreview(null);
    setPreviewLoading(true);
    startTransition(async () => {
      const p = await getCommunityPreview(c.id);
      setPreview(p);
      setPreviewLoading(false);
    });
  }

  // Groups are private → handle-only lookup. Clubs/guilds → public search.
  const handleOnly = kind === "group";

  function onSearch() {
    const q = query.trim();
    if (!q) return;
    setError(null);
    setNotice(null);
    startTransition(async () => {
      if (handleOnly) {
        const found = await findCommunityByHandle(q);
        setResults(found ? [found] : []);
      } else {
        setResults(await searchPublicCommunities(kind, q));
      }
      setSearched(true);
    });
  }

  function onJoin(c: DiscoveredCommunity) {
    if (!conductAccepted) {
      setPendingJoin(c);
      return;
    }
    doJoin(c);
  }

  function doJoin(c: DiscoveredCommunity) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await requestJoinCommunity(c.id);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      if (res.result === "joined" || res.result === "already_member") {
        router.push(`/friends/${kind}s?id=${c.id}`);
        router.refresh();
        onClose();
      } else {
        setNotice(`Request sent to ${c.name}. A leader will review it.`);
      }
    });
  }

  return (
    <>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="discover-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="discover-title" className="text-xl font-semibold tracking-tight">
            Find a {KIND_LABEL[kind].one}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          <p className="text-xs text-zinc-500">
            {handleOnly
              ? "Groups are private — enter a group's exact handle to request to join."
              : `Search public ${KIND_LABEL[kind].many} by name or handle.`}
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSearch();
                }
              }}
              placeholder={handleOnly ? "group-handle" : "Search…"}
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="button"
              onClick={onSearch}
              disabled={isPending || query.trim().length === 0}
              className="shrink-0 rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Search
            </button>
          </div>

          {notice && (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              {notice}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
            >
              {error}
            </p>
          )}

          {searched && results.length === 0 && !error && (
            <p className="rounded-md border border-dashed border-zinc-300 p-4 text-center text-sm text-zinc-500 dark:border-zinc-700">
              No {KIND_LABEL[kind].many} found.
            </p>
          )}

          <ul className="flex flex-col gap-2">
            {results.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-2 rounded-md border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="truncate text-xs text-zinc-500">
                      {c.handle ? `@${c.handle} · ` : ""}
                      {policyLabel(c.joinPolicy)}
                    </p>
                    {c.description && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">
                        {c.description}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <button
                      type="button"
                      onClick={() => onJoin(c)}
                      disabled={isPending || c.joinPolicy === "invite"}
                      title={
                        c.joinPolicy === "invite"
                          ? "Invite-only — ask a member for an invite"
                          : undefined
                      }
                      className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
                    >
                      {c.joinPolicy === "open"
                        ? "Join"
                        : c.joinPolicy === "application"
                          ? "Request"
                          : "Invite-only"}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePreview(c)}
                      className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      {previewId === c.id ? "Hide" : "Preview"}
                    </button>
                  </div>
                </div>

                {previewId === c.id && (
                  <div className="rounded-md border border-zinc-200 p-2 text-xs dark:border-zinc-800">
                    {previewLoading ? (
                      <p className="text-zinc-500">Loading…</p>
                    ) : preview && preview.id === c.id ? (
                      <div className="flex flex-col gap-1.5">
                        <p className="text-zinc-500">
                          {preview.memberCount} member
                          {preview.memberCount === 1 ? "" : "s"}
                        </p>
                        {preview.showMembers && preview.members.length > 0 && (
                          <div>
                            <p className="font-medium">Members</p>
                            <p className="text-zinc-600 dark:text-zinc-400">
                              {preview.members
                                .map(
                                  (m) =>
                                    m.displayName ??
                                    (m.username ? `@${m.username}` : "A member")
                                )
                                .join(", ")}
                            </p>
                          </div>
                        )}
                        {preview.showActivities &&
                          preview.activities.length > 0 && (
                            <div>
                              <p className="font-medium">Activities</p>
                              <p className="text-zinc-600 dark:text-zinc-400">
                                {preview.activities
                                  .map((a) => a.name)
                                  .join(", ")}
                              </p>
                            </div>
                          )}
                        {!preview.showMembers && !preview.showActivities && (
                          <p className="text-zinc-500">
                            This {KIND_LABEL[kind].one} only shows its name and
                            size to non-members.
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-zinc-500">Preview unavailable.</p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
    {pendingJoin && (
      <TermsModal
        agreement={COMMUNITY_CONDUCT_TERMS}
        onCancel={() => setPendingJoin(null)}
        onAccept={() => {
          const c = pendingJoin;
          setPendingJoin(null);
          setConductAccepted(true);
          if (c) doJoin(c);
        }}
      />
    )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Community body — sub-tab navigation: Home / Calendar / Chat / Settings.
// ---------------------------------------------------------------------------

type CommunityView =
  | "home"
  | "calendar"
  | "total"
  | "streaks"
  | "invitations"
  | "chat"
  | "settings";

function CommunityBody({
  detail,
  bundle,
  acks = {},
}: {
  detail: CommunityDetail;
  bundle: CommunityActivityBundle | null;
  /** For gating leadership tools behind the community guidelines. */
  acks?: Record<string, number>;
}) {
  const perms = detail.myPermissions;
  const canManage = isLeadership(detail.myRole);
  const canSeeSettings = hasAnyManagementPermission(perms);
  const [view, setView] = useState<CommunityView>("home");
  // Leadership gate: someone promoted into leadership (e.g. after joining by
  // direct invite) may never have accepted the community guidelines, which
  // cover how leadership tools may be used. The first time they open Settings
  // they accept them; cancelling returns them to the first tab.
  const [guidelinesOk, setGuidelinesOk] = useState(
    () => !needsAck(acks, COMMUNITY_CONDUCT_TERMS)
  );

  // Member tabs follow the leadership-configured order (migration 0068);
  // Settings is never part of that config — it's appended for management
  // viewers only.
  const MEMBER_TAB_LABEL: Record<string, string> = {
    home: "Home",
    calendar: "Calendar",
    total: "Total View",
    streaks: "Streaks",
    invitations: "Invitations",
    chat: "Chat",
  };
  const tabs = [
    ...detail.pageLayout.map((v) => ({ v: v as CommunityView, label: MEMBER_TAB_LABEL[v] })),
    ...(canSeeSettings ? [{ v: "settings" as CommunityView, label: "Settings" }] : []),
  ];

  // Clamp the selected view to a tab that actually exists (the layout may hide
  // the current one, or Settings may be unavailable) — fall back to the first.
  const active: CommunityView = tabs.some((t) => t.v === view)
    ? view
    : (tabs[0]?.v ?? "home");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <nav className="flex shrink-0 gap-0.5 overflow-x-auto rounded-md border border-zinc-200 p-0.5 sm:gap-1 dark:border-zinc-800">
        {tabs.map(({ v, label }) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`flex flex-auto items-center justify-center whitespace-nowrap rounded px-1.5 py-1 text-center text-[13px] font-medium transition-colors sm:flex-1 sm:px-3 sm:text-sm ${
              active === v
                ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {active === "home" && <CommunityHome detail={detail} />}
      {(active === "calendar" || active === "total" || active === "streaks") &&
        (bundle ? (
          <CommunityOwnedCalendar
            detail={detail}
            bundle={bundle}
            // A dedicated Total/Streaks top-level tab (migration 0071) forces
            // that view and hides the internal switcher; the Calendar tab keeps
            // the switcher (forcedView undefined).
            forcedView={
              active === "total"
                ? "total"
                : active === "streaks"
                  ? "grid"
                  : undefined
            }
          />
        ) : (
          <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
            Loading&hellip;
          </p>
        ))}
      {active === "invitations" && (
        <CommunityInvitations
          viewerId={detail.myUserId}
          communityId={detail.id}
          communityName={detail.name}
        />
      )}
      {active === "chat" &&
        (detail.chatEnabled ? (
          <CommunityChat
            communityId={detail.id}
            currentUserId={detail.myUserId}
            canPost={detail.chatWhoCanSpeak === "everyone" || canManage}
          />
        ) : (
          <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
            Chat is turned off for this {KIND_LABEL[detail.kind].one}.
          </p>
        ))}
      {active === "settings" && canSeeSettings && guidelinesOk && (
        <CommunitySettingsSection detail={detail} />
      )}
      {active === "settings" && canSeeSettings && !guidelinesOk && (
        <TermsModal
          agreement={COMMUNITY_CONDUCT_TERMS}
          onAccept={() => setGuidelinesOk(true)}
          onCancel={() => setView(tabs[0]?.v ?? "home")}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Home — editable landing page + community info + members (if shown) + leave.
// ---------------------------------------------------------------------------

function CommunityHome({ detail }: { detail: CommunityDetail }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const canManage = detail.myPermissions.can_edit_settings;
  const [editing, setEditing] = useState(false);

  // Fit clips Home to one screen; scroll grows. While editing we always
  // scroll (the editor can be tall).
  const scrollMode = editing || !detail.homeFitOnePage;

  function onLeave() {
    if (
      !window.confirm(
        `Leave ${detail.name}? You can request to rejoin later if the ${KIND_LABEL[detail.kind].one} allows it.`
      )
    )
      return;
    setError(null);
    startTransition(async () => {
      const res = await leaveCommunity(detail.id);
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Community identity — always visible, doesn't scroll. */}
      <div className="flex shrink-0 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <h2 className="truncate text-xl font-semibold tracking-tight">
            {detail.name}
          </h2>
          {canManage && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="shrink-0 text-xs font-medium text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
            >
              Edit home
            </button>
          )}
        </div>
        <p className="text-xs uppercase tracking-wide text-zinc-500">
          {detail.visibility === "public" ? "Public" : "Private"} ·{" "}
          {policyLabel(detail.joinPolicy)}
          {detail.showMembers &&
            ` · ${detail.memberCount} ${
              detail.memberCount === 1 ? "member" : "members"
            }`}
          {detail.handle && ` · @${detail.handle}`}
        </p>
        {detail.description && (
          <p className="whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">
            {detail.description}
          </p>
        )}
      </div>

      {/* Customizable widget area + members + leave. Respects the fit-one-
          page (clip) vs scroll setting; always scrolls while editing. */}
      <div
        className={`flex min-h-0 flex-1 flex-col gap-6 pr-1 ${
          scrollMode ? "overflow-y-auto" : "overflow-hidden"
        }`}
      >
        {editing ? (
          <CommunityHomeEditor
            detail={detail}
            onClose={() => setEditing(false)}
          />
        ) : (
          <CommunityHomeWidgets detail={detail} />
        )}

        {/* Members — shown only when leadership has enabled it. */}
        {!editing && detail.showMembers && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Members ({detail.memberCount})
            </h3>
            {detail.members.length > 0 && (
              <ul className="flex flex-col gap-1">
                {detail.members.map((m) => (
                  <li
                    key={m.userId}
                    className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <span className="min-w-0 truncate">
                      {m.displayName ??
                        (m.username ? `@${m.username}` : "A member")}
                    </span>
                    <span className="shrink-0 text-xs uppercase tracking-wide text-zinc-500">
                      {m.role === "leader"
                        ? "Leader"
                        : m.role === "co_leader"
                          ? "Co-leader"
                          : "Member"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {error}
          </p>
        )}

        {!editing && detail.myRole && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onLeave}
              disabled={isPending}
              className="rounded-md border border-red-300 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
            >
              Leave {KIND_LABEL[detail.kind].one}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Page layout editor (Settings) — leadership choose which member-facing sub-
// tabs show and in what order (migration 0068). Settings isn't listed here
// (it's always leadership-only). Saves on each change; at least one tab must
// stay enabled (the DB enforces this too).
// ---------------------------------------------------------------------------

const PAGE_TAB_LABEL: Record<CommunityMemberTab, string> = {
  home: "Home",
  calendar: "Calendar",
  total: "Total View",
  streaks: "Streaks",
  invitations: "Invitations",
  chat: "Chat",
};

function PageLayoutEditor({ detail }: { detail: CommunityDetail }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const enabled = detail.pageLayout;
  const disabled = MEMBER_TABS.filter((t) => !enabled.includes(t));
  const rows: Array<{ key: CommunityMemberTab; on: boolean }> = [
    ...enabled.map((key) => ({ key, on: true })),
    ...disabled.map((key) => ({ key, on: false })),
  ];
  const isDefault =
    enabled.length === DEFAULT_PAGE_LAYOUT.length &&
    enabled.every((k, i) => k === DEFAULT_PAGE_LAYOUT[i]);

  function save(next: CommunityMemberTab[]) {
    setError(null);
    startTransition(async () => {
      const res = await setCommunityPageLayout(detail.id, next);
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  function toggle(key: CommunityMemberTab, on: boolean) {
    if (on) {
      // disable — keep at least one tab
      if (enabled.length <= 1) return;
      save(enabled.filter((k) => k !== key));
    } else {
      save([...enabled, key]);
    }
  }

  function move(key: CommunityMemberTab, dir: -1 | 1) {
    const i = enabled.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= enabled.length) return;
    const next = [...enabled];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  }

  const iconBtn =
    "rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-900";

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
          Page layout
        </h4>
        {!isDefault && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => save([...DEFAULT_PAGE_LAYOUT])}
            className="text-xs font-medium text-zinc-500 hover:underline disabled:opacity-50"
          >
            Reset
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ key, on }) => {
          const pos = enabled.indexOf(key);
          return (
            <li
              key={key}
              className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 px-3 py-1.5 dark:border-zinc-800"
            >
              <label className="flex min-w-0 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={isPending || (on && enabled.length <= 1)}
                  onChange={() => toggle(key, on)}
                />
                <span className={on ? "" : "text-zinc-400"}>
                  {PAGE_TAB_LABEL[key]}
                </span>
              </label>
              {on && (
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${PAGE_TAB_LABEL[key]} up`}
                    disabled={isPending || pos <= 0}
                    onClick={() => move(key, -1)}
                    className={iconBtn}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${PAGE_TAB_LABEL[key]} down`}
                    disabled={isPending || pos >= enabled.length - 1}
                    onClick={() => move(key, 1)}
                    className={iconBtn}
                  >
                    ↓
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Settings (Phase 4) — leadership-only. A collapsible area with member
// management, admittance, and chat settings. Expandable later (custom
// ranks, discovery/outsider-visibility, etc.).
// ---------------------------------------------------------------------------

function CommunitySettingsSection({ detail }: { detail: CommunityDetail }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const policies = ALLOWED_JOIN_POLICIES[detail.kind];
  const visibilities = ALLOWED_VISIBILITIES[detail.kind];

  function run(action: Promise<{ error: string } | { ok: true }>) {
    setError(null);
    startTransition(async () => {
      const res = await action;
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  const selectCls =
    "rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900";

  const perms = detail.myPermissions;
  const canSetLeadership = isLeadership(detail.myRole);

  return (
    <div className="flex flex-col gap-6">
      {/* Pending join requests */}
      {perms.can_approve_requests && detail.pendingRequests.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Pending requests ({detail.pendingRequests.length})
          </h4>
          <ul className="flex flex-col gap-2">
            {detail.pendingRequests.map((r) => (
              <li
                key={r.id}
                className="flex items-start justify-between gap-3 rounded-md border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {r.displayName ??
                      (r.username ? `@${r.username}` : "Someone")}
                  </p>
                  {r.note && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-xs text-zinc-600 dark:text-zinc-400">
                      {r.note}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => run(decideJoinRequest(r.id, false))}
                    disabled={isPending}
                    className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => run(decideJoinRequest(r.id, true))}
                    disabled={isPending}
                    className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
                  >
                    Approve
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Members */}
      {(perms.can_promote || perms.can_kick) && (
        <section className="flex flex-col gap-2">
          <h4 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Members ({detail.members.length})
          </h4>
          <ul className="flex flex-col gap-1">
            {detail.members.map((m) => {
              const isSelf = m.userId === detail.myUserId;
              const targetIsLeadership =
                m.role === "leader" || m.role === "co_leader";
              // A can_promote holder who isn't real leadership can't touch
              // leadership members or grant leadership roles.
              const roleDisabled =
                isPending ||
                isSelf ||
                !perms.can_promote ||
                (targetIsLeadership && !canSetLeadership);
              return (
                <li
                  key={m.userId}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800"
                >
                  <span className="min-w-0 truncate">
                    {m.displayName ??
                      (m.username ? `@${m.username}` : "A member")}
                    {isSelf && (
                      <span className="ml-1 text-xs text-zinc-400">(you)</span>
                    )}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <select
                      value={m.role}
                      disabled={roleDisabled}
                      aria-label={`Role for ${m.displayName ?? "member"}`}
                      onChange={(e) =>
                        run(setMemberRole(detail.id, m.userId, e.target.value))
                      }
                      className={selectCls}
                    >
                      {canSetLeadership && (
                        <>
                          <option value="leader">Leader</option>
                          <option value="co_leader">Co-leader</option>
                        </>
                      )}
                      <option value="member">Member</option>
                      {detail.ranks.map((r) => (
                        <option key={r.id} value={rankRoleValue(r.id)}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    {perms.can_kick && !isSelf && m.role !== "leader" && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => run(kickMember(detail.id, m.userId))}
                        className="rounded-md border border-red-300 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
                      >
                        Kick
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Invite */}
      {perms.can_invite && <InviteCombobox communityId={detail.id} />}

      {/* Ranks */}
      {perms.can_edit_settings && <RanksEditor detail={detail} />}

      {/* Page layout — which member tabs show + their order */}
      {perms.can_edit_settings && <PageLayoutEditor detail={detail} />}

      {perms.can_edit_settings && (
        <>
        {/* Admittance */}
        <section className="flex flex-col gap-2">
          <h4 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Admittance
          </h4>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>Join policy</span>
            <select
              value={detail.joinPolicy}
              disabled={isPending}
              onChange={(e) =>
                run(
                  setCommunityJoinPolicy(
                    detail.id,
                    e.target.value as CommunityJoinPolicy
                  )
                )
              }
              className={selectCls}
            >
              {policies.map((p) => (
                <option key={p} value={p}>
                  {p === "open"
                    ? "Open"
                    : p === "application"
                      ? "Application"
                      : "Invite-only"}
                </option>
              ))}
            </select>
          </label>
          {visibilities.length > 1 && (
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>Visibility</span>
              <select
                value={detail.visibility}
                disabled={isPending}
                onChange={(e) =>
                  run(
                    setCommunityVisibility(
                      detail.id,
                      e.target.value as CommunityVisibility
                    )
                  )
                }
                className={selectCls}
              >
                {visibilities.map((v) => (
                  <option key={v} value={v}>
                    {v === "public" ? "Public" : "Private"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>Show members</span>
            <input
              type="checkbox"
              checked={detail.showMembers}
              disabled={isPending}
              onChange={(e) =>
                run(setCommunityShowMembers(detail.id, e.target.checked))
              }
              className="h-4 w-4 accent-zinc-900 dark:accent-zinc-50"
            />
          </label>

          {detail.visibility === "public" && (
            <div className="mt-1 flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
              <p className="text-xs font-medium text-zinc-500">
                What non-members see in search
              </p>
              <label className="flex items-center justify-between gap-2 text-sm">
                <span>Preview members</span>
                <input
                  type="checkbox"
                  checked={detail.outsiderShowMembers}
                  disabled={isPending}
                  onChange={(e) =>
                    run(
                      setCommunityOutsiderVisibility(
                        detail.id,
                        e.target.checked,
                        detail.outsiderShowActivities
                      )
                    )
                  }
                  className="h-4 w-4 accent-zinc-900 dark:accent-zinc-50"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-sm">
                <span>Preview activities</span>
                <input
                  type="checkbox"
                  checked={detail.outsiderShowActivities}
                  disabled={isPending}
                  onChange={(e) =>
                    run(
                      setCommunityOutsiderVisibility(
                        detail.id,
                        detail.outsiderShowMembers,
                        e.target.checked
                      )
                    )
                  }
                  className="h-4 w-4 accent-zinc-900 dark:accent-zinc-50"
                />
              </label>
              <p className="text-xs text-zinc-500">
                Name, description, and member count are always visible. These
                let outsiders peek at the roster and shared activities before
                joining.
              </p>
            </div>
          )}

          {detail.visibility === "public" && (
            <div className="mt-1 flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
              <label className="flex items-center justify-between gap-2 text-sm">
                <span>Public calendar page</span>
                <input
                  type="checkbox"
                  checked={detail.publicCalendar}
                  disabled={isPending}
                  onChange={(e) =>
                    run(setCommunityPublicCalendar(detail.id, e.target.checked))
                  }
                  className="h-4 w-4 accent-zinc-900 dark:accent-zinc-50"
                />
              </label>
              <p className="text-xs text-zinc-500">
                Anyone with the link can view this{" "}
                {KIND_LABEL[detail.kind].one}&apos;s calendar without logging in
                (read-only).
              </p>
              {detail.publicCalendar && (
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={`/c/${detail.id}`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url =
                        typeof window !== "undefined"
                          ? `${window.location.origin}/c/${detail.id}`
                          : `/c/${detail.id}`;
                      navigator.clipboard?.writeText(url);
                    }}
                    className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  >
                    Copy link
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Chat */}
        <section className="flex flex-col gap-2">
          <h4 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            Chat
          </h4>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={detail.chatEnabled}
              disabled={isPending}
              onChange={(e) =>
                run(
                  setCommunityChatSettings(
                    detail.id,
                    e.target.checked,
                    detail.chatWhoCanSpeak
                  )
                )
              }
              className="h-4 w-4 accent-zinc-900 dark:accent-zinc-50"
            />
            Enable community chat
          </label>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>Who can speak</span>
            <select
              value={detail.chatWhoCanSpeak}
              disabled={isPending || !detail.chatEnabled}
              onChange={(e) =>
                run(
                  setCommunityChatSettings(
                    detail.id,
                    detail.chatEnabled,
                    e.target.value as CommunityChatWhoCanSpeak
                  )
                )
              }
              className={selectCls}
            >
              <option value="everyone">Everyone</option>
              <option value="leadership">Leadership only</option>
            </select>
          </label>
          <p className="text-xs text-zinc-500">
            Turn the chat off to hide it entirely, or limit who can post.
          </p>
        </section>
        </>
      )}

        {error && (
          <p
            role="alert"
            className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {error}
          </p>
        )}
      </div>
  );
}

// ---------------------------------------------------------------------------
// Ranks editor (Settings → Ranks). Create custom roles with a permission
// bitmap, edit them inline, and delete them. Assigned to members via the
// role picker above (migration 0051).
// ---------------------------------------------------------------------------

function RanksEditor({ detail }: { detail: CommunityDetail }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
        Ranks
      </h4>
      <p className="text-xs text-zinc-500">
        Custom roles with specific permissions. Assign them to members in the
        list above.
      </p>
      {detail.ranks.length > 0 && (
        <ul className="flex flex-col gap-2">
          {detail.ranks.map((r) => (
            <RankRow key={r.id} rank={r} />
          ))}
        </ul>
      )}
      <NewRankForm communityId={detail.id} />
    </section>
  );
}

function PermissionChecks({
  value,
  onToggle,
  disabled,
}: {
  value: CommunityPermissions;
  onToggle: (k: CommunityPermission) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
      {COMMUNITY_PERMISSION_KEYS.map((k) => (
        <label
          key={k}
          title={COMMUNITY_PERMISSION_META[k].help}
          className="flex cursor-pointer items-center gap-1.5 text-xs"
        >
          <input
            type="checkbox"
            checked={value[k]}
            disabled={disabled}
            onChange={() => onToggle(k)}
            className="h-3.5 w-3.5 accent-zinc-900 dark:accent-zinc-50"
          />
          {COMMUNITY_PERMISSION_META[k].label}
        </label>
      ))}
    </div>
  );
}

function RankRow({ rank }: { rank: CommunityRank }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(rank.name);
  const [perms, setPerms] = useState<CommunityPermissions>(rank.permissions);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    name !== rank.name ||
    COMMUNITY_PERMISSION_KEYS.some((k) => perms[k] !== rank.permissions[k]);

  function toggle(k: CommunityPermission) {
    setPerms((p) => ({ ...p, [k]: !p[k] }));
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await updateCommunityRank(rank.id, name, perms);
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  function remove() {
    if (
      !window.confirm(
        `Delete the "${rank.name}" rank? Members who have it become plain members.`
      )
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await deleteCommunityRank(rank.id);
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          aria-label="Rank name"
          className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={remove}
          disabled={isPending}
          className="shrink-0 rounded-md border border-red-300 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
        >
          Delete
        </button>
      </div>
      <PermissionChecks value={perms} onToggle={toggle} disabled={isPending} />
      {dirty && (
        <button
          type="button"
          onClick={save}
          disabled={isPending || name.trim().length === 0}
          className="self-start rounded-md bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Save changes
        </button>
      )}
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}
    </li>
  );
}

function NewRankForm({ communityId }: { communityId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [perms, setPerms] = useState<CommunityPermissions>({
    ...NO_PERMISSIONS,
  });
  const [error, setError] = useState<string | null>(null);

  function toggle(k: CommunityPermission) {
    setPerms((p) => ({ ...p, [k]: !p[k] }));
  }

  function create() {
    setError(null);
    startTransition(async () => {
      const res = await createCommunityRank(communityId, name, perms);
      if ("error" in res) {
        setError(res.error);
      } else {
        setName("");
        setPerms({ ...NO_PERMISSIONS });
        setOpen(false);
        router.refresh();
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        + New rank
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
      <input
        type="text"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        placeholder="Rank name (e.g. Officer)"
        className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <PermissionChecks value={perms} onToggle={toggle} disabled={isPending} />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={create}
          disabled={isPending || name.trim().length === 0}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Create rank
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}
    </div>
  );
}

function policyLabel(p: CommunityJoinPolicy): string {
  return p === "open"
    ? "Open"
    : p === "application"
      ? "Application"
      : "Invite-only";
}

// ---------------------------------------------------------------------------
// Create modal
// ---------------------------------------------------------------------------

function CreateCommunityModal({
  kind,
  onClose,
}: {
  kind: CommunityKind;
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [handle, setHandle] = useState("");
  const [visibility, setVisibility] = useState<CommunityVisibility>(
    ALLOWED_VISIBILITIES[kind][0]
  );
  const [joinPolicy, setJoinPolicy] = useState<CommunityJoinPolicy>(
    ALLOWED_JOIN_POLICIES[kind][0]
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useBodyScrollLock();

  const visibilities = ALLOWED_VISIBILITIES[kind];
  const policies = ALLOWED_JOIN_POLICIES[kind];

  function submit() {
    setError(null);
    startTransition(async () => {
      const res = await createCommunity({
        kind,
        name,
        description,
        handle,
        visibility,
        joinPolicy,
      });
      if ("error" in res) {
        setError(res.error);
        return;
      }
      // Land the user on the new community and refresh so the server
      // page picks it up.
      const qs = new URLSearchParams();
      qs.set("id", res.id);
      router.push(`?${qs.toString()}`, { scroll: false });
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-community-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="new-community-title" className="text-xl font-semibold tracking-tight">
            New {KIND_LABEL[kind].one}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <label className="block">
            <span className="text-sm font-medium">Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder={`My ${KIND_LABEL[kind].one}`}
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-sm font-medium">
              Description{" "}
              <span className="font-normal text-zinc-500">(optional)</span>
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="What's this for?"
              className="mt-1 w-full resize-none rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-sm font-medium">
              Handle{" "}
              <span className="font-normal text-zinc-500">(optional)</span>
            </span>
            <p className="text-xs text-zinc-500">
              3–32 chars, lowercase letters / digits / _ / -. Used so friends
              can search for your {KIND_LABEL[kind].one}.
            </p>
            <div className="mt-1 flex items-center rounded-md border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900">
              <span className="pl-3 text-sm text-zinc-500">@</span>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                maxLength={32}
                placeholder="my-handle"
                className="flex-1 rounded-md bg-transparent px-2 py-2 text-sm outline-none"
              />
            </div>
          </label>

          {visibilities.length > 1 && (
            <fieldset className="mt-4">
              <legend className="text-sm font-medium">Visibility</legend>
              <div className="mt-1 flex flex-col gap-1">
                {visibilities.map((v) => (
                  <label
                    key={v}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="visibility"
                      value={v}
                      checked={visibility === v}
                      onChange={() => setVisibility(v)}
                      className="h-4 w-4"
                    />
                    <span>{v === "public" ? "Public" : "Private"}</span>
                    <span className="text-xs text-zinc-500">
                      {v === "public"
                        ? "Discoverable by anyone."
                        : "Handle- or invite-only."}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="mt-4">
            <legend className="text-sm font-medium">Join policy</legend>
            <div className="mt-1 flex flex-col gap-1">
              {policies.map((p) => (
                <label
                  key={p}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="radio"
                    name="joinPolicy"
                    value={p}
                    checked={joinPolicy === p}
                    onChange={() => setJoinPolicy(p)}
                    className="h-4 w-4"
                  />
                  <span>
                    {p === "open"
                      ? "Open — anyone can join"
                      : p === "application"
                        ? "Application — request + approve"
                        : "Invite-only"}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
            >
              {error}
            </p>
          )}
        </div>

        <div className="border-t border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={submit}
            disabled={isPending || name.trim().length === 0}
            className="w-full touch-manipulation rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {isPending ? "Creating…" : `Create ${KIND_LABEL[kind].one}`}
          </button>
        </div>
      </div>
    </div>
  );
}
