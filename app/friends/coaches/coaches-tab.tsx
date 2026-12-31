"use client";

// ---------------------------------------------------------------------------
// The Coaches tab. It opens on the coaches themselves: yours first, then everyone
// you could write to. Coaching others is one row at the bottom, until you do it,
// and then your clients come first.
// ---------------------------------------------------------------------------

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Avatar } from "@/app/_components/avatar";
import { PendingLink } from "@/app/_components/pending-link";
import {
  endCoaching,
  getMyCoachReview,
  setCoachStatus,
  submitCoachReview,
  type CoachDirectoryEntry,
  type CoachPlanOffer,
  type CoachingParty,
  type MyCoachProfile,
  type PendingCoachApplication,
} from "@/app/actions/coaches";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

import { ShareRhythmsButton } from "../share-modal";
import { CoachDirectory, CoachStatusBadge, PRIMARY, QUIET, Specialties, nameOf, priceLabel } from "./coach-ui";
import { CoachOffersSection } from "./coach-plans";

const STEPS = ["Tell a coach what you're after.", "They send you a plan.", "Say yes, and it's on your calendar."];

export function CoachesTab({
  directory,
  myProfile,
  isAdmin,
  pending,
  myCoaches,
  myClients,
  offers,
  acks,
}: {
  directory: CoachDirectoryEntry[];
  myProfile: MyCoachProfile | null;
  isAdmin: boolean;
  pending: PendingCoachApplication[];
  myCoaches: CoachingParty[];
  myClients: CoachingParty[];
  offers: CoachPlanOffer[];
  acks: Record<string, number>;
}) {
  const active = myCoaches.filter((c) => c.status === "active").map((c) => c.otherUserId);
  // The ones you already have are above, not in both lists.
  const others = directory.filter((c) => !active.includes(c.userId));
  return (
    <div className="flex flex-col gap-8 pb-6">
      {isAdmin && pending.length > 0 && <AdminReviewQueue pending={pending} />}
      <CoachOffersSection offers={offers} />

      {myClients.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Your clients</h2>
          <ul className="flex flex-col gap-3">
            {myClients.map((c) => (
              <PartyRow key={c.otherUserId} party={c} role="client" />
            ))}
          </ul>
        </section>
      )}

      {myCoaches.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Your {myCoaches.length === 1 ? "coach" : "coaches"}</h2>
          <ul className="flex flex-col gap-3">
            {myCoaches.map((c) => (
              <PartyRow key={c.otherUserId} party={c} role="coach" />
            ))}
          </ul>
        </section>
      ) : (
        <ol className="grid grid-cols-3 gap-3 rounded-2xl bg-zinc-100 p-4 dark:bg-zinc-900">
          {STEPS.map((step, i) => (
            <li key={step} className="flex flex-col gap-1 text-sm leading-snug">
              <span aria-hidden className="font-display text-3xl font-semibold leading-none">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      )}

      {(others.length > 0 || myCoaches.length === 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{myCoaches.length > 0 ? "More coaches" : "Find your coach"}</h2>
          <CoachDirectory directory={others} engagedIds={active} acks={acks} />
        </section>
      )}

      <PendingLink
        href="/friends/coaches/apply"
        className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-zinc-300 px-4 py-3 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        <span className="min-w-0">
          <span className="block font-semibold">{myProfile ? "Your coach profile" : "Coach others"}</span>
          <span className="block text-sm text-zinc-600 dark:text-zinc-400">
            {myProfile ? "Your card, your price and your plans" : "Set your own price and send people plans"}
          </span>
        </span>
        {myProfile && <CoachStatusBadge status={myProfile.status} />}
      </PendingLink>
    </div>
  );
}

function PartyRow({
  party,
  role,
}: {
  party: CoachingParty;
  /** "coach" = the other person coaches me; "client" = I coach them. */
  role: "coach" | "client";
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reviewOpen, setReviewOpen] = useState(false);
  const name = nameOf(party, "Someone");
  const page = `/friends/coaches/${party.otherUserId}`;

  return (
    <li className="flex flex-col gap-1 rounded-2xl border border-zinc-200 bg-white px-4 pb-1.5 pt-4 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center gap-3">
        <Avatar id={party.otherUserId} name={name} />
        <p className="min-w-0 flex-1">
          <span className="font-display block break-words text-lg font-semibold leading-tight">{name}</span>
          {party.status === "ended" && <span className="block text-sm text-zinc-600 dark:text-zinc-400">Ended</span>}
        </p>
        <PendingLink href={`${page}/chat`} className={PRIMARY}>
          Chat
        </PendingLink>
      </div>
      <div className="-ml-2.5 flex flex-wrap items-center">
        {role === "coach" ? (
          <>
            <ShareRhythmsButton friendId={party.otherUserId} friendName={name} label="Share activities" className={QUIET} />
            <button type="button" onClick={() => setReviewOpen(true)} className={QUIET}>
              Review
            </button>
          </>
        ) : (
          <PendingLink href={`${page}/shared`} className={`${QUIET} inline-flex items-center`}>
            What they share
          </PendingLink>
        )}
        {party.status === "active" && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              if (!window.confirm(`End coaching with ${name}? What's on the calendar stays.`)) return;
              startTransition(async () => {
                const res = await endCoaching(party.otherUserId);
                if (!("error" in res)) router.refresh();
              });
            }}
            className={QUIET}
          >
            End
          </button>
        )}
      </div>
      {reviewOpen && (
        <ReviewModal
          coachUserId={party.otherUserId}
          coachName={name}
          onClose={() => setReviewOpen(false)}
          onSaved={() => {
            setReviewOpen(false);
            router.refresh();
          }}
        />
      )}
    </li>
  );
}

function ReviewModal({
  coachUserId,
  coachName,
  onClose,
  onSaved,
}: {
  coachUserId: string;
  coachName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  useBodyScrollLock();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");

  useEffect(() => {
    let active = true;
    getMyCoachReview(coachUserId).then((r) => {
      if (active && r) {
        setRating(r.rating);
        setBody(r.body ?? "");
      }
    });
    return () => {
      active = false;
    };
  }, [coachUserId]);

  function submit() {
    setError(null);
    startTransition(async () => {
      const res = await submitCoachReview(coachUserId, rating, body);
      if ("error" in res) setError(res.error);
      else onSaved();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-3 rounded-t-2xl bg-white p-5 shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <h2 className="text-lg font-semibold tracking-tight">
          Review {coachName}
        </h2>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              className={`text-2xl ${
                n <= rating ? "text-amber-500" : "text-zinc-300 dark:text-zinc-600"
              }`}
            >
              ★
            </button>
          ))}
        </div>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder="How was your experience? (optional)"
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={isPending}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {isPending ? "Saving…" : "Submit review"}
          </button>
        </div>
      </div>
    </div>
  );
}

function AdminReviewQueue({ pending }: { pending: PendingCoachApplication[] }) {
  return (
    <section className="flex flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
      <h2 className="text-sm font-semibold text-amber-700 dark:text-amber-400">
        Coach applications ({pending.length})
      </h2>
      <ul className="flex flex-col gap-2">
        {pending.map((a) => (
          <AdminReviewRow key={a.userId} app={a} />
        ))}
      </ul>
    </section>
  );
}

function AdminReviewRow({ app }: { app: PendingCoachApplication }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const name = app.displayName ?? (app.username ? `@${app.username}` : "Applicant");

  function decide(status: "verified" | "rejected") {
    setError(null);
    startTransition(async () => {
      const res = await setCoachStatus(app.userId, status);
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-2 rounded-md border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{name}</p>
        <p className="text-xs text-zinc-500">
          {priceLabel(app.priceAmount, app.priceUnit)}
        </p>
        <Specialties keys={app.specialties} />
        {app.bio && (
          <p className="mt-1 whitespace-pre-wrap break-words text-xs text-zinc-600 dark:text-zinc-400">
            {app.bio}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={() => decide("verified")}
          className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          Verify
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => decide("rejected")}
          className="rounded-md border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
        >
          Reject
        </button>
      </div>
    </li>
  );
}
