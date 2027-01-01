"use client";

// ---------------------------------------------------------------------------
// AdventureDetail — one adventure in full: what / where (map + Open in Maps),
// skill level + requirements, equipment, length / distance / elevation,
// people needed, prerequisites (with your ✓), anything else, reviews.
//
// Sharing (migration 0097, approved adventures): "Invite people" opens the
// normal invitation form prefilled; "Add to a group" opens the group
// activity form (communities where you may add activities). Both keep the link,
// so whoever then does it gets the adventure marked done.
//
// Actions: "+ Add to my calendar" (the normal add form, prefilled and linked
// — completing it logs an outing), "I've done this" (a popup to log an outing:
// date, time, review, conditions; as many as you like), and for the submitter / admin: Edit / Delete; admins
// also Approve / Reject pending submissions.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

import {
  deleteAdventure,
  getAdventureReviews,
  reviewAdventureSubmission,
  type AdventureReview,
} from "@/app/actions/adventures";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import { NewActivityModal } from "@/app/_components/new-activity-modal";
import { ShareLinkButton } from "@/app/_components/share-link";
import {
  SKILL_LABEL,
  adventureCalendarNotes,
  adventureEndDate,
  adventureInvitationNotes,
  formatDistance,
  formatDuration,
  neverSolo,
  typeLabel,
  type Adventure,
  type Outing,
} from "@/lib/domain/adventures";
import { adventureWorkout } from "@/app/adventures/adventure-workout";
import { goodRun } from "@/lib/domain/good-run";
import type { Invitation, InvitationCommunity } from "@/lib/domain/invitations";
import { Linked } from "@/app/_components/linked";
import type { Certificate } from "@/lib/domain/kit";
import { outlook, ownScale, type Fitness } from "@/lib/domain/levels";
import { eventWhen, raceName, siteName } from "@/lib/domain/races";
import type { TagMap } from "@/lib/domain/tags";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { mapsLink } from "@/lib/ui/maps-link";

import { ConditionsSection, FeedbackSection, InvitationsSection } from "./adventure-extras";
import { MyOutings, OutingModal, Stars, outingDate } from "./outings";
import type { TerrainBundle } from "@/app/actions/terrain";
import type { Road } from "@/lib/domain/road";
import type { MissionLine } from "@/lib/supabase/missions";
import { NeedsSection } from "./needs";
import { OutlookSection } from "./outlook";
import { RoadSection } from "./road";
import { hasTerrain, TerrainSection } from "./terrain-section";

// Loaded on tap: both live in large modules this page otherwise doesn't need.
const InvitationFormModal = dynamic(() =>
  import("@/app/friends/invitations/invitations-tab").then((m) => m.InvitationFormModal)
);
const AddToCalendarModal = dynamic(() =>
  import("@/app/friends/invitations/invitations-tab").then((m) => m.AddToCalendarModal)
);
const CommunityActivityFormModal = dynamic(() =>
  import("@/app/friends/_community-calendar").then((m) => m.ActivityFormModal)
);

const smallBtn =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";

export function AdventureDetail({
  adventure: a,
  fitness,
  gear,
  certificates,
  terrain,
  road,
  mission,
  adventures,
  doneIds,
  userId,
  isAdmin,
  distUnit,
  todayStr,
  tagMap,
  communities,
  invitations,
  onClose,
  onEdit,
  onSuggestEdit,
  onOpenOther,
}: {
  communities: InvitationCommunity[];
  /** Open invitations to this one that the viewer can see, soonest first. */
  invitations: Invitation[];
  adventure: Adventure;
  fitness: Fitness;
  /** What the viewer has. */
  gear: string[];
  certificates: Certificate[];
  terrain: TerrainBundle;
  /** The suggested way up to this one. */
  road: Road;
  /** Set when they're already getting ready for it. */
  mission: MissionLine | null;
  adventures: Adventure[];
  doneIds: ReadonlySet<string>;
  userId: string;
  isAdmin: boolean;
  distUnit: "km" | "mi";
  todayStr: string;
  tagMap: TagMap;
  onClose: () => void;
  onEdit: () => void;
  onSuggestEdit: () => void;
  onOpenOther: (id: string) => void;
}) {
  useBodyScrollLock();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState<"invite" | "community" | null>(null);
  const [shared, setShared] = useState<"invite" | "community" | null>(null);
  const addable = communities.filter((c) => c.canHost);
  const [communityId, setCommunityId] = useState(addable[0]?.id ?? "");
  // A race goes on its own day.
  const onDay = a.eventOn && a.eventOn >= todayStr ? a.eventOn : todayStr;
  const endDate = adventureEndDate(onDay, a.estDurationMinutes);
  const when = eventWhen(a.eventOn, todayStr);
  // The outing popup: a new one, or one being edited.
  const [logging, setLogging] = useState<"new" | Outing | null>(null);
  const [joining, setJoining] = useState<Invitation | null>(null);
  // Bumped after a save, so the sections that load their own data reload.
  const [version, setVersion] = useState(0);
  const nested = adding || sharing !== null || logging !== null || joining !== null;
  const [reviews, setReviews] = useState<AdventureReview[] | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const isOwner = a.createdBy === userId;
  const canEdit = isAdmin || (isOwner && a.status !== "approved");
  const done = a.doneOn !== null;
  const size = outlook(a, fitness);
  const runnable = !!a.trailRun || goodRun(a, terrain.byAdventure[a.id]?.terrain);
  const onOutingSaved = useCallback(() => {
    setLogging(null);
    setVersion((v) => v + 1);
  }, [setLogging, setVersion]);
  const closeOuting = useCallback(() => setLogging(null), [setLogging]);
  const onJoined = useCallback(() => {
    setJoining(null);
    router.refresh();
  }, [router, setJoining]);

  useEffect(() => {
    let live = true;
    void getAdventureReviews(a.id).then((rs) => {
      if (!live) return;
      setReviews(rs);
    });
    return () => {
      live = false;
    };
  }, [a.id, version]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !nested) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, nested]);

  function run(fn: () => Promise<{ ok: true } | { error: string }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      else {
        after?.();
        router.refresh();
      }
    });
  }

  // Stable: both forms call it from an effect once the action succeeds.
  const onShared = useCallback(() => {
    setShared(sharing);
    setSharing(null);
    router.refresh();
  }, [sharing, router]);

  const facts: Array<[string, string]> = [];
  const dur = formatDuration(a.estDurationMinutes);
  if (dur) facts.push(["Length", dur]);
  const dist = formatDistance(a.distanceKm, distUnit);
  if (dist) facts.push(["Distance", dist]);
  if (a.elevationGainM !== null)
    facts.push([
      "Elevation gain",
      distUnit === "mi"
        ? `${Math.round(a.elevationGainM * 3.28084).toLocaleString()} ft`
        : `${a.elevationGainM.toLocaleString()} m`,
    ]);
  if (a.climbGrade) facts.push(["Hardest grade", a.climbGrade]);
  // Nobody saying how many people doesn't make a climb fine alone.
  if (a.minPeople > 1) facts.push(["People", `${a.minPeople}+ needed`]);
  else if (!neverSolo(a.category)) facts.push(["People", "Solo OK"]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="adventure-detail-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 id="adventure-detail-title" className="break-words text-xl font-semibold tracking-tight">
              {a.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{typeLabel(a)}</span>
              {!a.trailRun && runnable && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">🏃 Good to run too</span>
              )}
              {!ownScale(a.category) && !a.climbGrade && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{SKILL_LABEL[a.skillLevel]}</span>
              )}
              {a.status !== "approved" && (
                <span
                  className={`rounded px-1.5 py-0.5 font-medium ${
                    a.status === "pending"
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                  }`}
                >
                  {a.status === "pending" ? "Awaiting approval" : "Not approved"}
                </span>
              )}
              {done && (
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {a.outings.length > 1 ? `✓ Done ${a.outings.length} times, last ` : "✓ Done "}
                  {outingDate(a.doneOn!)}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 text-sm">
          {a.status === "rejected" && a.reviewNote && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">
              Reviewer’s note: {a.reviewNote}
            </p>
          )}
          {a.eventUrl && (
            <section className="flex flex-col gap-1 rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-900">
              {a.races.length > 0 && <p className="font-medium">{a.races.map(raceName).join(", ")}</p>}
              {when && <p>{when.charAt(0).toUpperCase() + when.slice(1)}</p>}
              <a
                href={a.eventUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="tap self-start font-medium underline underline-offset-2"
              >
                Sign up at {siteName(a.eventUrl)}
              </a>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">Check the date there before you plan around it.</p>
            </section>
          )}
          <MyOutings outings={a.outings} onEdit={setLogging} onDeleted={() => setVersion((v) => v + 1)} />
          <InvitationsSection invitations={invitations} minPeople={a.minPeople} onJoin={setJoining} />
          {size && <OutlookSection outlook={size} adventure={a} distUnit={distUnit} />}
          <NeedsSection adventure={a} gear={gear} certificates={certificates} todayStr={todayStr} />
          {a.status === "approved" && hasTerrain(a.category) && (
            <TerrainSection
              adventureId={a.id}
              state={terrain.byAdventure[a.id]}
              done={terrain.done}
              didIt={done}
              isAdmin={isAdmin}
            />
          )}
          {a.description && <p className="whitespace-pre-wrap">{a.description}</p>}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <span>📍 {a.locationLabel}</span>
              <a
                href={mapsLink(a)}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs font-medium underline underline-offset-2"
              >
                Open in Maps
              </a>
            </div>
            <LocationMapLazy point={{ lat: a.lat, lng: a.lng }} height={160} />
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-zinc-500">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          {a.skillNotes && (
            <section>
              <h3 className="text-xs text-zinc-500">Skills needed</h3>
              <p className="mt-1 whitespace-pre-wrap">{a.skillNotes}</p>
            </section>
          )}

          {a.prerequisites.length > 0 && (
            <section>
              <h3 className="text-xs text-zinc-500">Do these first</h3>
              <ul className="mt-1 flex flex-col gap-1">
                {a.prerequisites.map((p) => (
                  <li key={p.id} className="flex items-center gap-2">
                    <span aria-hidden>{doneIds.has(p.id) ? "✅" : "○"}</span>
                    <button
                      type="button"
                      onClick={() => onOpenOther(p.id)}
                      className="min-w-0 flex-1 truncate text-left underline-offset-2 hover:underline"
                    >
                      {p.name}
                    </button>
                    <span className="text-xs text-zinc-500">
                      {p.kind === "required" ? "Required" : "Recommended"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {a.status === "approved" && (
            <RoadSection goal={a} road={road} adventures={adventures} onOpen={onOpenOther} />
          )}

          {a.otherInfo && (
            <section>
              <h3 className="text-xs text-zinc-500">Good to know</h3>
              <p className="mt-1 whitespace-pre-wrap break-words">
                <Linked text={a.otherInfo} />
              </p>
            </section>
          )}

          {a.status === "approved" && (
            <>
              <ConditionsSection key={version} adventureId={a.id} category={a.category} userId={userId} isAdmin={isAdmin} todayStr={todayStr} />
            </>
          )}

          {a.status === "approved" && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs text-zinc-500">
                Reviews{a.avgRating !== null ? ` · ★ ${a.avgRating} (${a.reviewCount})` : ""}
                {a.doneCount > 0 ? ` · ${a.doneCount} done it` : ""}
              </h3>
              {reviews === null ? (
                <p className="text-xs text-zinc-500">Loading…</p>
              ) : reviews.length === 0 ? (
                <p className="text-xs text-zinc-500">No reviews yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {reviews.map((r) => (
                    <li key={r.id} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span>
                          <span className="font-medium">{r.userId === userId ? "You" : r.name}</span>
                          <span className="text-zinc-500"> · {outingDate(r.on)}</span>
                        </span>
                        <Stars rating={r.rating} />
                      </div>
                      {r.body && <p className="mt-1 whitespace-pre-wrap break-words">{r.body}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {a.status === "approved" && !canEdit && (
            <FeedbackSection adventureId={a.id} onSuggestEdit={onSuggestEdit} />
          )}

          {isAdmin && a.status === "pending" && (
            <section className="flex flex-col gap-2 rounded-md border border-amber-300 p-3 dark:border-amber-800">
              <h3 className="text-xs font-medium text-amber-700 dark:text-amber-300">
                Review submission
              </h3>
              {rejecting && (
                <textarea
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  maxLength={1000}
                  rows={2}
                  placeholder="Note to the submitter (optional)"
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => reviewAdventureSubmission(a.id, "approved"), onClose)}
                  className={primaryBtn}
                >
                  Approve
                </button>
                {rejecting ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => reviewAdventureSubmission(a.id, "rejected", rejectNote), onClose)}
                    className={smallBtn}
                  >
                    Send rejection
                  </button>
                ) : (
                  <button type="button" disabled={pending} onClick={() => setRejecting(true)} className={smallBtn}>
                    Reject…
                  </button>
                )}
              </div>
            </section>
          )}

          {shared && (
            <p
              role="status"
              className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
            >
              {shared === "invite" ? (
                <>
                  Invitation posted and on your calendar.{" "}
                  <Link href="/friends/invitations" className="underline underline-offset-2">
                    See it in Invitations
                  </Link>
                </>
              ) : (
                <>
                  Added to {communities.find((c) => c.id === communityId)?.name ?? "the group"}
                  &rsquo;s calendar.
                </>
              )}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          {a.status === "approved" && (
            <Link href={mission ? `/mission?id=${mission.id}` : `/mission/new?from=adventures&adventure=${a.id}${a.trailRun ? "&as=run" : ""}`} className={primaryBtn}>
              {mission ? "My mission" : "Make this my mission"}
            </Link>
          )}
          {a.status === "approved" && (
            <button type="button" onClick={() => setAdding(true)} disabled={pending} className={smallBtn}>
              + Add to my calendar
            </button>
          )}
          {a.status === "approved" && (
            <button
              type="button"
              onClick={() => {
                setShared(null);
                setSharing("invite");
              }}
              disabled={pending}
              className={smallBtn}
            >
              Invite people
            </button>
          )}
          {a.status === "approved" && (
            <ShareLinkButton kind="adventure" refId={a.id} className={smallBtn}>
              Send to someone
            </ShareLinkButton>
          )}
          {a.status === "approved" && addable.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShared(null);
                setSharing("community");
              }}
              disabled={pending}
              className={smallBtn}
            >
              Add to a group
            </button>
          )}
          {a.status === "approved" && (
            <button type="button" disabled={pending} onClick={() => setLogging("new")} className={smallBtn}>
              {done ? "+ Log it again" : "✓ I’ve done this"}
            </button>
          )}
          {canEdit && (
            <button type="button" onClick={onEdit} disabled={pending} className={smallBtn}>
              Edit
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (window.confirm(`Delete “${a.name}”? This can't be undone.`))
                  run(() => deleteAdventure(a.id), onClose);
              }}
              className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {sharing && (
        <div onClick={(e) => e.stopPropagation()}>
          {sharing === "invite" ? (
            <InvitationFormModal
              existing={null}
              defaults={{
                adventureId: a.id,
                name: a.name,
                notes: adventureInvitationNotes(a),
                locationName: a.locationLabel,
                coords: { lat: a.lat, lng: a.lng },
                minLevel: size?.skill && size.needs ? { skill: size.skill, level: size.needs } : undefined,
                startDate: onDay,
                endDate,
                startTime: "09:00",
              }}
              communities={communities}
              tagMap={tagMap}
              onClose={() => setSharing(null)}
              onSaved={onShared}
            />
          ) : (
            <CommunityActivityFormModal
              communityId={communityId}
              todayStr={todayStr}
              tagMap={tagMap}
              defaults={{
                adventureId: a.id,
                name: a.name,
                notes: adventureCalendarNotes(a),
                startDate: onDay,
                endDate,
              }}
              header={
                <select
                  value={communityId}
                  onChange={(e) => setCommunityId(e.target.value)}
                  aria-label="Group"
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {addable.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              }
              onClose={() => setSharing(null)}
              onSaved={onShared}
            />
          )}
        </div>
      )}

      {logging && (
        <div onClick={(e) => e.stopPropagation()}>
          <OutingModal
            adventure={a}
            outing={logging === "new" ? null : logging}
            myTerrain={terrain.byAdventure[a.id]?.mine ?? null}
            runnable={runnable}
            userId={userId}
            todayStr={todayStr}
            onClose={closeOuting}
            onSaved={onOutingSaved}
          />
        </div>
      )}

      {joining && (
        <div onClick={(e) => e.stopPropagation()}>
          <AddToCalendarModal inv={joining} onClose={() => setJoining(null)} onDone={onJoined} />
        </div>
      )}

      {adding && (
        <div onClick={(e) => e.stopPropagation()}>
          <NewActivityModal
            startDate={onDay}
            tagMap={tagMap}
            title="Add to my calendar"
            initial={{ name: a.name.slice(0, 120), notes: adventureCalendarNotes(a), end_date: endDate, entry_workout: adventureWorkout(a, distUnit) }}
            hidden={{ adventureId: a.id }}
            onClose={() => setAdding(false)}
          />
        </div>
      )}
    </div>
  );
}
