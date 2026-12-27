"use client";

// An invitation in the list (compact, so many fit on a screen) and its details,
// opened by tapping anywhere on the card except its links.

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

import { cancelInvitation, getInvitationAttendees, leaveInvitation } from "@/app/actions/invitations";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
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
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { mapsLink } from "@/lib/ui/maps-link";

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

function GoingBadge() {
  return (
    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
      ✓ Going
    </span>
  );
}

export function InvitationCard({ inv, onOpen }: { inv: Invitation; onOpen: () => void }) {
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
        {inv.iAmGoing && <GoingBadge />}
      </div>
      <p className="truncate">
        🗓 {whenLabel(inv)}
        {times ? ` · ${times}` : ""}
      </p>
      <div className="flex items-center gap-2">
        <p className="min-w-0 truncate">
          {LOCATION_KIND[inv.locationKind].emoji} {inv.locationName}
        </p>
        {inv.distanceKm !== null && <span className="shrink-0">{formatDistance(inv.distanceKm)}</span>}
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
const chip =
  "rounded-full border border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400";

export function InvitationDetails({
  inv,
  tagMap,
  myLevels,
  onClose,
  onJoin,
  onEdit,
  onChanged,
}: {
  inv: Invitation;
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
  // Whoever runs it sees who is coming.
  useEffect(() => {
    if (!inv.canManage) return;
    let live = true;
    void getInvitationAttendees(inv.id).then((a) => live && setAttendees(a));
    return () => {
      live = false;
    };
  }, [inv.id, inv.canManage, inv.attendeeCount]);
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={inv.name}
      className="fixed inset-0 z-50 overflow-y-auto bg-white dark:bg-zinc-950"
    >
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 p-6 pb-10">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 self-start text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          ← Back
        </button>
        <div>
          <div className="flex items-start justify-between gap-3">
            <h2 className="min-w-0 break-words text-2xl font-semibold tracking-tight">{inv.name}</h2>
            {inv.iAmGoing && <GoingBadge />}
          </div>
          <p className="mt-1 text-sm text-zinc-500">{hostOf(inv)}</p>
        </div>

        <p className="text-sm">
          🗓 {whenLabel(inv)}
          {times ? ` · ${times}` : ""}
        </p>

        <div className="flex flex-col gap-2 text-sm">
          <p className="whitespace-pre-wrap break-words">
            {kind.emoji}{" "}
            {inv.locationKind === "online"
              ? linkParts(inv.locationName).map((p, i) =>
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
                )
              : inv.locationName}
          </p>
          <p className="text-xs text-zinc-500">
            {kind.label}
            {inv.distanceKm !== null ? ` · ${formatDistance(inv.distanceKm)} away` : ""}
          </p>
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
          <span className={chip}>{audienceSummary(inv)}</span>
          <span className={chip}>{minLevelLabel(inv.minLevel)}</span>
          <span className={chip}>{[`${inv.attendeeCount} going`, spotsLeft(inv)].filter(Boolean).join(" · ")}</span>
          {inv.tags.map((t) => (
            <TagChip key={t} name={t} tags={tagMap} size="xs" />
          ))}
        </div>
        {attendees && (
          <section>
            <h3 className="text-sm font-medium">Going ({attendees.length})</h3>
            {attendees.length === 0 ? (
              <p className="mt-1 text-sm text-zinc-500">No one yet.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {attendees.map((a) => (
                  <li key={a.userId} className="break-words">
                    {a.name}
                    {a.userId === inv.hostUserId ? " (host)" : ""}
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
          {inv.iAmGoing && inv.myActivityId ? (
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
          ) : (
            <button
              type="button"
              disabled={isPending || full}
              onClick={onJoin}
              className="min-h-11 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              {full ? "Full" : "+ Add to my calendar"}
            </button>
          )}
          {inv.canManage && (
            <>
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
      </div>
    </div>
  );
}
