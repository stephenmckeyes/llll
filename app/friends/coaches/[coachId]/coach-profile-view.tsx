"use client";

// ---------------------------------------------------------------------------
// A coach's own page: who they are, the plans they let anyone read, and what
// people said about them. The way to write to them stays in reach at the bottom.
// ---------------------------------------------------------------------------

import type { CoachDirectoryEntry, CoachPlanDetail, CoachReview } from "@/app/actions/coaches";
import { BackButton } from "@/app/_components/back-button";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";

import { CoachPhoto, PRIMARY, Rating, ReviewList, Specialties, nameOf, priceLabel, useEngage } from "../coach-ui";

export function CoachProfileView({
  coach,
  reviews,
  plans,
  engaged,
  acks,
  back,
}: {
  coach: CoachDirectoryEntry;
  reviews: CoachReview[];
  plans: CoachPlanDetail[];
  engaged: boolean;
  acks: Record<string, number>;
  /** The list they came from. */
  back: string;
}) {
  const { engage, going, asking } = useEngage(acks);
  return (
    <main className="trail-top mx-auto flex h-full w-full max-w-2xl flex-col bg-white dark:bg-zinc-950">
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto p-6">
        <div className="flex flex-col gap-4">
          <BackButton href={back} label="Coaches" />
          <div className="flex items-center gap-5">
            <CoachPhoto coach={coach} big />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <h1 className="break-words text-3xl font-semibold leading-tight tracking-tight">{nameOf(coach)}</h1>
              <Specialties keys={coach.specialties} />
              <p className="flex flex-wrap gap-x-3 text-sm">
                <span className="font-semibold">{priceLabel(coach.priceAmount, coach.priceUnit)}</span>
                <Rating coach={coach} />
              </p>
            </div>
          </div>
          {coach.bio && <p className="whitespace-pre-wrap break-words leading-relaxed">{coach.bio}</p>}
        </div>

        {plans.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold tracking-tight">Plans you can read now</h2>
            {plans.map((p) => (
              <PlanPreview key={p.id} plan={p} />
            ))}
          </section>
        )}

        {reviews.length > 0 && (
          <section className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold tracking-tight">What people say</h2>
            <ReviewList reviews={reviews} />
          </section>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-200 px-6 py-3 dark:border-zinc-800">
        {asking}
        <button type="button" disabled={going} onClick={() => engage(coach.userId)} className={`${PRIMARY} min-h-12 text-base`}>
          {going ? "Opening…" : engaged ? "Open chat" : "Message"}
        </button>
      </div>
    </main>
  );
}

function PlanPreview({ plan }: { plan: CoachPlanDetail }) {
  return (
    <details className="rounded-2xl border border-zinc-200 px-4 dark:border-zinc-800">
      <summary className="flex min-h-14 items-center py-3">
        <span className="min-w-0">
          <span className="block break-words font-semibold">{plan.title}</span>
          <span className="block text-sm text-zinc-600 dark:text-zinc-400">
            {plan.activities.length} {plan.activities.length === 1 ? "activity" : "activities"}
            {plan.visibility === "private" && ", shared with you"}
          </span>
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-zinc-200 py-3 dark:border-zinc-800">
        {plan.description && <p className="whitespace-pre-wrap break-words text-sm">{plan.description}</p>}
        <ul className="flex flex-col gap-2">
          {plan.activities.map((a) => (
            <li key={a.id} className="text-sm">
              <span className="font-medium">{a.name}</span>{" "}
              <span className="text-zinc-600 dark:text-zinc-400">{summarizeRhythm(a.rhythm, a.scheduledTimes)}</span>
              {a.notes && <span className="block whitespace-pre-wrap break-words text-zinc-600 dark:text-zinc-400">{a.notes}</span>}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
