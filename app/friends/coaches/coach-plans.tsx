"use client";

// ---------------------------------------------------------------------------
// Coach plans UI (migration 0081):
//   * CoachOffersSection — a client's incoming PLAN offers (a plan + all its
//     activities), with Accept (materializes every activity) / Decline.
//   * CoachPlansSection — the coach's library of plans (each a title +
//     description + multiple activities). Create here; each plan opens its own
//     page for editing its activities + sending it.
// ---------------------------------------------------------------------------

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  acceptCoachPlanOffer,
  createCoachPlan,
  declineCoachPlanOffer,
  type CoachPlanOffer,
  type CoachPlanSummary,
} from "@/app/actions/coaches";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { PendingLink } from "@/app/_components/pending-link";

import { PRIMARY, QUIET } from "./coach-ui";

function fmtDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// --- Offers (client side) --------------------------------------------------

export function CoachOffersSection({ offers }: { offers: CoachPlanOffer[] }) {
  if (offers.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{offers.length === 1 ? "A plan for you" : "Plans for you"}</h2>
      <ul className="flex flex-col gap-3">
        {offers.map((o) => (
          <OfferRow key={o.id} offer={o} />
        ))}
      </ul>
    </section>
  );
}

function OfferRow({ offer }: { offer: CoachPlanOffer }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function act(kind: "accept" | "decline") {
    setError(null);
    startTransition(async () => {
      const res =
        kind === "accept"
          ? await acceptCoachPlanOffer(offer.id)
          : await declineCoachPlanOffer(offer.id);
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-2xl border-2 border-emerald-600 bg-white p-4 dark:border-emerald-500 dark:bg-zinc-950">
      <div>
        <p className="font-display break-words text-lg font-semibold leading-tight">{offer.planTitle}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          From {offer.coachName}, starting {fmtDate(offer.startDate)}
        </p>
      </div>
      {offer.planDescription && <p className="whitespace-pre-wrap break-words text-sm">{offer.planDescription}</p>}
      {offer.activities.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-sm">
          {offer.activities.map((a, i) => (
            <li key={i}>
              <span className="font-medium">{a.name}</span>{" "}
              <span className="text-zinc-600 dark:text-zinc-400">{summarizeRhythm(a.rhythm, a.scheduledTimes)}</span>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex items-center gap-1">
        <button type="button" disabled={isPending} onClick={() => act("accept")} className={`${PRIMARY} flex-1 !px-3`}>
          {isPending ? "Working…" : "Add to my calendar"}
        </button>
        <button type="button" disabled={isPending} onClick={() => act("decline")} className={QUIET}>
          No thanks
        </button>
      </div>
    </li>
  );
}

// --- Plan library (coach side) ---------------------------------------------

export function CoachPlansSection({ plans }: { plans: CoachPlanSummary[] }) {
  const [creating, setCreating] = useState(false);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">Your plans</h2>
      {plans.length > 0 && (
        <ul className="flex flex-col divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {plans.map((p) => (
            <li key={p.id}>
              <PendingLink href={`/friends/coaches/plans/${p.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.title}</span>
                  <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                    {p.activityCount} {p.activityCount === 1 ? "activity" : "activities"}
                    {p.visibility === "public" && ", anyone can read it"}
                  </span>
                </span>
              </PendingLink>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setCreating(true)}
        className="flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-300 px-4 py-3 text-center hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        <span className="font-semibold">+ New plan</span>
        {plans.length === 0 && (
          <span className="text-sm text-zinc-600 dark:text-zinc-400">Activities you put together once and send to anyone you coach</span>
        )}
      </button>

      {creating && <NewPlanModal onClose={() => setCreating(false)} />}
    </section>
  );
}

function NewPlanModal({ onClose }: { onClose: () => void }) {
  useBodyScrollLock();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const inputCls =
    "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  function create() {
    setError(null);
    if (!title.trim()) {
      setError("Give the plan a title.");
      return;
    }
    startTransition(async () => {
      const res = await createCoachPlan(title, description);
      if ("error" in res) setError(res.error);
      else router.push(`/friends/coaches/plans/${res.id}`);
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
        <h2 className="text-lg font-semibold tracking-tight">New plan</h2>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Plan title (e.g. 8-Week Beginner Strength)"
          maxLength={120}
          className={inputCls}
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="What this plan is, who it's for, how to use it (optional)"
          className={inputCls}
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
            onClick={create}
            disabled={isPending}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {isPending ? "Creating…" : "Create & open"}
          </button>
        </div>
      </div>
    </div>
  );
}
