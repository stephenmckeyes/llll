"use client";

// An invitation in the list (compact, so many fit on a screen) and its details,
// opened by tapping anywhere on the card except its links.

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

import {
  answerInvitationRequest,
  askToJoinInvitation,
  cancelInvitation,
  getInvitationAttendees,
  getInvitationRequests,
  leaveInvitation,
} from "@/app/actions/invitations";
import { BackButton } from "@/app/_components/back-button";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import { ShareLinkButton } from "@/app/_components/share-link";
import { TagChip } from "@/app/_components/tag-chip";
import {
  LOCATION_KIND,
  audienceSummary,
  formatDistance,
  isFull,
  linkParts,
  meetsMinLevel,
  minLevelLabel,
  type Invitation,
} from "@/lib/domain/invitations";
import { levelInPlainWords, type MyLevels } from "@/lib/domain/levels";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import type { TagMap } from "@/lib/domain/tags";
import { zoneName } from "@/lib/domain/time-zones";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { mapsLink } from "@/lib/ui/maps-link";

import { InvitationChat } from "./invitation-chat";

function formatDate(d: string): string {
  const dt = new Date(`${d}T00:00:00`);
  return dt.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function whenLabel(inv: Invitation): string {
  if (inv.rhythm.type === "single") {
    if (inv.endDate && inv.endDate > inv.startDate) {
      return `${formatDate(inv.startDate)} – ${formatDate(inv.endDate)}`;
    }
    return formatDate(inv.startDate);
  }
  const rhythm = summarizeRhythm(inv.rhythm, []);
  const until = inv.endDate ? ` until ${formatDate(inv.endDate)}` : "";
  return `${rhythm} · from ${formatDate(inv.startDate)}${until}`;
}

const pointOf = (inv: Invitation) =>
  inv.latitude !== null && inv.longitude !== null ? { lat: inv.latitude, lng: inv.longitude } : null;

const hostOf = (inv: Invitation) =>
  `${inv.hostCommunityName ? "Hosted by" : "From"} ${inv.hostCommunityName ?? inv.hostName ?? "someone"}`;

const spotsLeft = (inv: Invitation) =>
  inv.capacity === null ? null : `${Math.max(inv.capacity - inv.guestCount, 0)} spots left`;

function useTimes(inv: Invitation): string {
  const format = useTimeFormat();
  return inv.scheduledTimes.map((t, i) => formatTimeRange(t, inv.scheduledEndTimes[i], format)).join(", ");
}

const amber = "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200";
function StatusBadge({ inv }: { inv: Invitation }) {
  const [text, tone] =
    inv.requestCount > 0
      ? [`${inv.requestCount} asking`, amber]
      : inv.iAmGoing
        ? ["✓ Going", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"]
        : inv.myRequest === "pending"
          ? ["Asked to join", amber]
          : [null, ""];
  if (!text) return null;
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>{text}</span>;
}

/** Text whose web addresses can be tapped. */
function Linked({ text }: { text: string }) {
  return linkParts(text).map((p, i) =>
    p.href ? (
      <a
        key={i}
        href={p.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="break-all font-medium underline underline-offset-2"
      >
        {p.text}
      </a>
    ) : (
      p.text
    )
  );
}

export function InvitationCard({ inv, onOpen }: { inv: Invitation; onOpen: () => void }) {
  const unit = useDistanceUnit();
  const times = useTimes(inv);
  const point = pointOf(inv);
  // Links sit above the card-wide button, with room for a thumb.
  const link = "relative z-10 -my-1.5 shrink-0 py-1.5 font-medium underline underline-offset-2";
  return (
    <li className="relative flex flex-col gap-1 rounded-lg border border-zinc-200 p-3 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 truncate text-left text-sm font-semibold text-zinc-900 after:absolute after:inset-0 after:rounded-lg dark:text-zinc-100"
        >
          {inv.name}
        </button>
        <StatusBadge inv={inv} />
      </div>
      <p className="truncate">
        🗓 {whenLabel(inv)}
        {times ? ` · ${times}` : ""}
      </p>
      <div className="flex items-center gap-2">
        <p className="min-w-0 truncate">
          {LOCATION_KIND[inv.locationKind].emoji} {inv.locationName}
        </p>
        {inv.distanceKm !== null && (
          <span className="shrink-0">
            {inv.locationKind === "private" ? "~" : ""}
            {formatDistance(inv.distanceKm, unit)}
          </span>
        )}
        {point && (
          <a href={mapsLink(point)} target="_blank" rel="noopener noreferrer" className={link}>
            Open in Maps
          </a>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate">
          {[hostOf(inv), `${inv.attendeeCount} going`, spotsLeft(inv), inv.minLevel && minLevelLabel(inv.minLevel)]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {inv.adventureId && (
          <Link href={`/adventures?open=${inv.adventureId}`} className={link}>
            View adventure
          </Link>
        )}
      </div>
    </li>
  );
}

const btn =
  "min-h-11 rounded-md border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primary =
  "min-h-11 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const chip =
  "rounded-full border border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400";

export function InvitationDetails({
  inv,
  viewerId,
  tagMap,
  myLevels,
  onClose,
  onJoin,
  onEdit,
  onChanged,
}: {
  inv: Invitation;
  viewerId: string;
  tagMap: TagMap;
  myLevels: MyLevels | null;
  onClose: () => void;
  onJoin: () => void;
  onEdit: () => void;
  onChanged: () => void;
}) {
  useBodyScrollLock();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [attendees, setAttendees] = useState<Array<{ userId: string; name: string }> | null>(null);
  const [requests, setRequests] = useState<Awaited<ReturnType<typeof getInvitationRequests>>>([]);
  /** The person whose private chat is open (host only). */
  const [chatWith, setChatWith] = useState<{ id: string; name: string } | null>(null);
  // Whoever runs it sees who is coming and who is asking.
  useEffect(() => {
    if (!inv.canManage) return;
    let live = true;
    void getInvitationAttendees(inv.id).then((a) => live && setAttendees(a));
    void getInvitationRequests(inv.id).then((r) => live && setRequests(r));
    return () => {
      live = false;
    };
  }, [inv.id, inv.canManage, inv.attendeeCount, inv.requestCount]);
  const times = useTimes(inv);
  const unit = useDistanceUnit();
  const point = pointOf(inv);
  const full = isFull(inv);
  const kind = LOCATION_KIND[inv.locationKind];

  function run(fn: () => Promise<{ error: string } | { ok: true }>) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if ("error" in res) setError(res.error);
      else onChanged();
    });
  }
  const answer = (userId: string, accept: boolean) =>
    run(async () => {
      const res = await answerInvitationRequest(inv.id, userId, accept);
      setRequests(await getInvitationRequests(inv.id));
      return res;
    });
  const hostTimes = inv.hostSchedule?.scheduledTimes[0];
  const format = useTimeFormat();
  const mustAsk = inv.byApproval && !inv.iAmGoing && !inv.canManage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={inv.name}
      className="fixed inset-0 z-50 overflow-y-auto bg-white dark:bg-zinc-950"
    >
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 p-6 pb-10">
        <BackButton onClick={onClose} label="Back" />
        <div>
          <div className="flex items-start justify-between gap-3">
            <h2 className="min-w-0 break-words text-2xl font-semibold tracking-tight">{inv.name}</h2>
            <StatusBadge inv={inv} />
          </div>
          <p className="mt-1 text-sm text-zinc-500">{hostOf(inv)}</p>
        </div>

        <p className="text-sm">
          🗓 {whenLabel(inv)}
          {times ? ` · ${times}` : ""}
          {hostTimes && inv.timeZone && (
            <span className="block text-xs text-zinc-500">
              Your time. {formatTimeRange(hostTimes, inv.hostSchedule?.scheduledEndTimes[0], format)} in{" "}
              {zoneName(inv.timeZone)}, where it was posted.
            </span>
          )}
        </p>

        <div className="flex flex-col gap-2 text-sm">
          <p className="whitespace-pre-wrap break-words">
            {kind.emoji} {inv.locationName}
          </p>
          {(inv.locationKind !== "online" || inv.distanceKm !== null) && inv.locationName !== kind.label && (
            <p className="text-xs text-zinc-500">
              {kind.label}
              {inv.distanceKm !== null
                ? ` · ${inv.locationKind === "private" ? "about " : ""}${formatDistance(inv.distanceKm, unit)} away`
                : ""}
            </p>
          )}
          {inv.details ? (
            <p className="whitespace-pre-wrap break-words">
              <Linked text={inv.details} />
            </p>
          ) : (
            inv.locationKind !== "public" && (
              <p className="text-xs text-zinc-500">
                {inv.locationKind === "online" ? "The link shows" : "Directions show"} once you’re going.
              </p>
            )
          )}
          {point && (
            <>
              <LocationMapLazy point={point} height={180} />
              <a
                href={mapsLink(point)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center self-start font-medium underline underline-offset-2"
              >
                Open in Maps
              </a>
            </>
          )}
        </div>

        {inv.adventureId && (
          <Link
            href={`/adventures?open=${inv.adventureId}`}
            className="flex min-h-11 items-center self-start text-sm font-medium underline underline-offset-2"
          >
            View adventure
          </Link>
        )}

        {inv.notes && <p className="whitespace-pre-wrap break-words text-sm">{inv.notes}</p>}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className={chip}>{audienceSummary(inv, unit)}</span>
          <span className={chip}>{minLevelLabel(inv.minLevel)}</span>
          {inv.byApproval && <span className={chip}>Host approves who joins</span>}
          <span className={chip}>{[`${inv.attendeeCount} going`, spotsLeft(inv)].filter(Boolean).join(" · ")}</span>
          {inv.tags.map((t) => (
            <TagChip key={t} name={t} tags={tagMap} size="xs" />
          ))}
        </div>
        {requests.length > 0 && (
          <section>
            <h3 className="text-sm font-medium">Asking to join</h3>
            <ul className="mt-1 flex flex-col gap-2 text-sm">
              {requests.map((r) => (
                <li key={r.userId} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 basis-full break-words">
                    {r.name}
                    {r.declined ? " (declined)" : ""}
                  </span>
                  <button
                    type="button"
                    disabled={isPending || full}
                    onClick={() => answer(r.userId, true)}
                    className={primary}
                  >
                    {full ? "Full" : "Accept"}
                  </button>
                  {!r.declined && (
                    <button type="button" disabled={isPending} onClick={() => answer(r.userId, false)} className={btn}>
                      Decline
                    </button>
                  )}
                  <button type="button" onClick={() => setChatWith({ id: r.userId, name: r.name })} className={btn}>
                    Message
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {attendees && (
          <section>
            <h3 className="text-sm font-medium">Going ({attendees.length})</h3>
            {attendees.length === 0 ? (
              <p className="mt-1 text-sm text-zinc-500">No one yet.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {attendees.map((a) => (
                  <li key={a.userId} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 break-words">
                      {a.name}
                      {a.userId === inv.hostUserId ? " (host)" : ""}
                    </span>
                    {a.userId !== viewerId && (
                      <button
                        type="button"
                        onClick={() => setChatWith({ id: a.userId, name: a.name })}
                        className="min-h-11 shrink-0 px-2 text-sm font-medium underline underline-offset-2"
                      >
                        Message
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {inv.minLevel && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {levelInPlainWords(inv.minLevel.skill, inv.minLevel.level, unit)}
            {myLevels && !inv.iAmGoing && !meetsMinLevel(inv.minLevel, myLevels)
              ? myLevels[inv.minLevel.skill] === null
                ? " You don’t have a level for this yet."
                : ` You’re ${myLevels[inv.minLevel.skill]}.`
              : ""}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {mustAsk ? (
            inv.myRequest === "declined" ? (
              <p className="text-sm text-zinc-500">The host didn’t accept your request.</p>
            ) : inv.myRequest === "pending" ? (
              <>
                <p className="text-sm">Waiting for the host’s answer.</p>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => run(() => askToJoinInvitation(inv.id, false))}
                  className={btn}
                >
                  Take it back
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isPending || full}
                onClick={() => run(() => askToJoinInvitation(inv.id, true))}
                className={primary}
              >
                {full ? "Full" : "Ask to join"}
              </button>
            )
          ) : !(inv.iAmGoing && inv.myActivityId) ? (
            <button
              type="button"
              disabled={isPending || (full && !inv.iAmGoing)}
              onClick={onJoin}
              className={primary}
            >
              {full && !inv.iAmGoing ? "Full" : "+ Add to my calendar"}
            </button>
          ) : null}
          {inv.iAmGoing && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                if (!window.confirm(`Leave "${inv.name}"? It'll be archived from your calendar.`)) return;
                run(() => leaveInvitation(inv.id));
              }}
              className={btn}
            >
              Leave
            </button>
          )}
          {inv.canManage && (
            <>
              {/* One that's only for a group stays in the group. */}
              {inv.audiences.some((a) => a !== "community") && (
                <ShareLinkButton kind="invitation" refId={inv.id} className={btn}>
                  Send to someone
                </ShareLinkButton>
              )}
              <button type="button" onClick={onEdit} className={btn}>
                Edit
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (
                    !window.confirm(
                      `Cancel "${inv.name}"? It comes off your calendar, and people who joined are told so they can remove it from theirs.`
                    )
                  )
                    return;
                  run(() => cancelInvitation(inv.id));
                }}
                className="min-h-11 rounded-md border border-red-300 px-4 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
              >
                Cancel invitation
              </button>
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <InvitationChat inv={inv} viewerId={viewerId} openWith={chatWith} />
      </div>
    </div>
  );
}
