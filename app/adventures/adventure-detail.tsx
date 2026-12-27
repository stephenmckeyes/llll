"use client";

// ---------------------------------------------------------------------------
// AdventureDetail — one adventure in full: what / where (map + Open in Maps),
// skill level + requirements, equipment, length / distance / elevation,
// people needed, prerequisites (with your ✓), anything else, reviews.
//
// Sharing (migration 0097, approved adventures): "Invite people" opens the
// normal invitation form prefilled; "Add to a community" opens the community
// activity form (communities where you may add activities). Both keep the link,
// so whoever then does it gets the adventure marked done.
//
// Actions: "+ Add to my calendar" (the normal add form, prefilled and linked
// — completing it marks the adventure done), "I've done this" / undo,
// a review once done, and for the submitter / admin: Edit / Delete; admins
// also Approve / Reject pending submissions.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

import {
  deleteAdventure,
  deleteMyAdventureReview,
  getAdventureReviews,
  reviewAdventureSubmission,
  setAdventureDone,
  submitAdventureReview,
  type AdventureReview,
} from "@/app/actions/adventures";
import { CARDIO_NAME, TimeBoxes } from "@/app/_components/cardio-fields";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import { NewActivityModal } from "@/app/_components/new-activity-modal";
import {
  CATEGORY_LABEL,
  SKILL_LABEL,
  adventureCalendarNotes,
  adventureEndDate,
  adventureInvitationNotes,
  formatDistance,
  formatDuration,
  invitationSkill,
  type Adventure,
} from "@/lib/domain/adventures";
import {
  BLANK_CARDIO,
  draftTime,
  type CardioDraft,
} from "@/lib/domain/cardio";
import { newEntryId, type WorkoutPlan } from "@/lib/domain/entries";
import type { InvitationCommunity } from "@/lib/domain/invitations";
import { outlook, type Fitness } from "@/lib/domain/levels";
import type { TagMap } from "@/lib/domain/tags";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { mapsLink } from "@/lib/ui/maps-link";

import { ConditionsSection, FeedbackSection, GoingSection } from "./adventure-extras";
import type { TerrainBundle } from "@/app/actions/terrain";
import type { Road } from "@/lib/domain/road";
import { OutlookSection } from "./outlook";
import { RoadSection } from "./road";
import { hasTerrain, TerrainSection } from "./terrain-section";

// Loaded on tap: both live in large modules this page otherwise doesn't need.
const InvitationFormModal = dynamic(() =>
  import("@/app/friends/invitations/invitations-tab").then((m) => m.InvitationFormModal)
);
const CommunityActivityFormModal = dynamic(() =>
  import("@/app/friends/_community-calendar").then((m) => m.ActivityFormModal)
);

const smallBtn =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";

/** Hikes and runs go on the calendar as a workout with the distance and climb
 *  filled in, so completing one only asks for the time. */
function adventureWorkout(a: Adventure, distUnit: "km" | "mi"): WorkoutPlan | undefined {
  if ((a.category !== "hike" && a.category !== "run") || !a.distanceKm) return undefined;
  if ((a.estDurationMinutes ?? 0) > 1440) return undefined; // one entry per day wouldn't fit
  return {
    unit: distUnit === "mi" ? "lb" : "kg",
    distUnit,
    exercises: [
      {
        id: newEntryId("x"),
        name: CARDIO_NAME[a.category],
        sets: 1,
        target: null,
        measure: "reps",
        weight: null,
        restSec: 0,
        type: a.category,
        distanceM: a.distanceKm * 1000,
        climbM: a.elevationGainM,
        packKg: null,
      },
    ],
  };
}

export function AdventureDetail({
  adventure: a,
  fitness,
  terrain,
  road,
  adventures,
  doneIds,
  userId,
  isAdmin,
  distUnit,
  todayStr,
  tagMap,
  communities,
  onClose,
  onEdit,
  onSuggestEdit,
  onOpenOther,
}: {
  communities: InvitationCommunity[];
  adventure: Adventure;
  fitness: Fitness;
  terrain: TerrainBundle;
  /** The suggested way up to this one. */
  road: Road;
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
  const endDate = adventureEndDate(todayStr, a.estDurationMinutes);
  const nested = adding || sharing !== null;
  const [reviews, setReviews] = useState<AdventureReview[] | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const mine = reviews?.find((r) => r.userId === userId) ?? null;
  const isOwner = a.createdBy === userId;
  const canEdit = isAdmin || (isOwner && a.status !== "approved");
  const done = a.doneOn !== null;
  const onFoot = outlook(a, fitness);
  const [marking, setMarking] = useState(false);
  const [doneDate, setDoneDate] = useState(todayStr);
  const [time, setTime] = useState<Pick<CardioDraft, "h" | "m" | "s">>(BLANK_CARDIO);

  useEffect(() => {
    let live = true;
    void getAdventureReviews(a.id).then((rs) => {
      if (!live) return;
      setReviews(rs);
      const m = rs.find((r) => r.userId === userId);
      if (m) {
        setRating(m.rating);
        setBody(m.body ?? "");
      }
    });
    return () => {
      live = false;
    };
  }, [a.id, userId]);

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
  }, [sharing]);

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
  facts.push(["People", a.minPeople > 1 ? `${a.minPeople}+ needed` : "Solo OK"]);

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
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{CATEGORY_LABEL[a.category]}</span>
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{SKILL_LABEL[a.skillLevel]}</span>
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
                  ✓ Done {a.doneOn}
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
              Reviewer&rsquo;s note: {a.reviewNote}
            </p>
          )}
          {onFoot && <OutlookSection outlook={onFoot} adventure={a} />}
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
                <dt className="text-xs uppercase tracking-wide text-zinc-500">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          {a.skillNotes && (
            <section>
              <h3 className="text-xs uppercase tracking-wide text-zinc-500">Skills needed</h3>
              <p className="mt-1 whitespace-pre-wrap">{a.skillNotes}</p>
            </section>
          )}

          {a.equipment.length > 0 && (
            <section>
              <h3 className="text-xs uppercase tracking-wide text-zinc-500">Equipment</h3>
              <div className="mt-1 flex flex-wrap gap-1">
                {a.equipment.map((e) => (
                  <span key={e} className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800">
                    {e}
                  </span>
                ))}
              </div>
            </section>
          )}

          {a.prerequisites.length > 0 && (
            <section>
              <h3 className="text-xs uppercase tracking-wide text-zinc-500">Do these first</h3>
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
            <RoadSection
              goal={a}
              suggested={road}
              started={terrain.roads.find((r) => r.adventureId === a.id) ?? null}
              adventures={adventures}
              onOpen={onOpenOther}
            />
          )}

          {a.otherInfo && (
            <section>
              <h3 className="text-xs uppercase tracking-wide text-zinc-500">Good to know</h3>
              <p className="mt-1 whitespace-pre-wrap">{a.otherInfo}</p>
            </section>
          )}

          {a.status === "approved" && (
            <>
              <ConditionsSection adventureId={a.id} userId={userId} isAdmin={isAdmin} todayStr={todayStr} />
              <GoingSection
                key={shared ?? "none"}
                adventureId={a.id}
                minPeople={a.minPeople}
                todayStr={todayStr}
              />
            </>
          )}

          {a.status === "approved" && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs uppercase tracking-wide text-zinc-500">
                Reviews{a.avgRating !== null ? ` · ★ ${a.avgRating} (${a.reviewCount})` : ""}
                {a.doneCount > 0 ? ` · ${a.doneCount} done it` : ""}
              </h3>
              {done ? (
                <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={rating === n}
                        aria-label={`${n} star${n === 1 ? "" : "s"}`}
                        onClick={() => setRating(n)}
                        className={`text-2xl leading-none ${n <= rating ? "text-amber-500" : "text-zinc-300 dark:text-zinc-700"}`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    maxLength={2000}
                    rows={2}
                    placeholder="How was it? Tips for others?"
                    className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={pending || rating === 0}
                      onClick={() =>
                        run(
                          () => submitAdventureReview(a.id, rating, body),
                          () => void getAdventureReviews(a.id).then(setReviews)
                        )
                      }
                      className={primaryBtn}
                    >
                      {mine ? "Update review" : "Post review"}
                    </button>
                    {mine && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => deleteMyAdventureReview(a.id),
                            () => {
                              setRating(0);
                              setBody("");
                              void getAdventureReviews(a.id).then(setReviews);
                            }
                          )
                        }
                        className={smallBtn}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-500">Reviews are from people who&rsquo;ve done it.</p>
              )}
              {reviews === null ? (
                <p className="text-xs text-zinc-500">Loading…</p>
              ) : reviews.filter((r) => r.userId !== userId).length === 0 ? (
                !mine && <p className="text-xs text-zinc-500">No reviews yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {reviews
                    .filter((r) => r.userId !== userId)
                    .map((r) => (
                      <li key={r.userId} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium">{r.name}</span>
                          <span className="text-amber-500" aria-label={`${r.rating} of 5`}>
                            {"★".repeat(r.rating)}
                            <span className="text-zinc-300 dark:text-zinc-700">{"★".repeat(5 - r.rating)}</span>
                          </span>
                        </div>
                        {r.body && <p className="mt-1 whitespace-pre-wrap">{r.body}</p>}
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
              <h3 className="text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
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
                  Invitation posted.{" "}
                  <Link href="/friends/invitations" className="underline underline-offset-2">
                    See it in Invitations
                  </Link>
                </>
              ) : (
                <>
                  Added to {communities.find((c) => c.id === communityId)?.name ?? "the community"}
                  &rsquo;s calendar.
                </>
              )}
            </p>
          )}
          {marking && !done && (
            <section className="flex flex-col gap-3 rounded-md border border-zinc-300 p-3 dark:border-zinc-700">
              <input
                type="date"
                value={doneDate}
                max={todayStr}
                onChange={(e) => setDoneDate(e.target.value)}
                aria-label="Date you did it"
                className="w-44 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
              <TimeBoxes value={time} onChange={setTime} />
              <p className="text-xs text-zinc-500">
                The time is optional. It helps estimate how long other adventures will take you.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pending || !doneDate || doneDate > todayStr}
                  onClick={() =>
                    run(
                      () => setAdventureDone(a.id, true, doneDate, draftTime(time)),
                      () => setMarking(false)
                    )
                  }
                  className={primaryBtn}
                >
                  Save
                </button>
                <button type="button" onClick={() => setMarking(false)} className={smallBtn}>
                  Cancel
                </button>
              </div>
            </section>
          )}
          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          {a.status === "approved" && (
            <button type="button" onClick={() => setAdding(true)} disabled={pending} className={primaryBtn}>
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
              Add to a community
            </button>
          )}
          {a.status === "approved" &&
            (done ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (window.confirm("Unmark this adventure as done?")) run(() => setAdventureDone(a.id, false));
                }}
                className={smallBtn}
              >
                Undo done
              </button>
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  onFoot ? setMarking(true) : run(() => setAdventureDone(a.id, true, todayStr))
                }
                className={smallBtn}
              >
                ✓ I&rsquo;ve done this
              </button>
            ))}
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
                skill: invitationSkill(a.skillLevel),
                startDate: todayStr,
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
                endDate,
              }}
              header={
                <select
                  value={communityId}
                  onChange={(e) => setCommunityId(e.target.value)}
                  aria-label="Community"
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

      {adding && (
        <div onClick={(e) => e.stopPropagation()}>
          <NewActivityModal
            startDate={todayStr}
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
