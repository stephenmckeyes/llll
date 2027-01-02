// ---------------------------------------------------------------------------
// /reviews/[cadence]/[start] — one review as slides. Reads the raw rows for the
// period + the one before, calculates, and hands the numbers to the viewer.
// ---------------------------------------------------------------------------

import { notFound } from "next/navigation";

import { getMyInvitationTagMap } from "@/app/actions/invitations";
import { getMyLevelResults } from "@/app/actions/levels";
import { getReviewSetup } from "@/app/actions/reviews";
import { getMyLifts } from "@/app/actions/strength";
import { getWeeklyAdventure } from "@/app/actions/weekly-adventure";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { gainsIn, newPlaces } from "@/lib/domain/level-gains";
import { quoteFor } from "@/lib/domain/quotes";
import {
  buildReview,
  parsePeriod,
  periodOf,
  previousPeriod,
  type ReviewData,
} from "@/lib/domain/reviews";

import { ReviewSlides } from "./review-slides";

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ cadence: string; start: string }>;
}) {
  const { cadence, start } = await params;
  const { supabase } = await requireOnboardedUser();
  const { today } = await getReviewSetup();
  const period = parsePeriod(cadence, start, today);
  if (!period) notFound();

  // Only the one that just ended comes with an adventure: it's for the week ahead. A longer
  // review has the same one as that week's.
  const latest = period.start === previousPeriod(periodOf(period.cadence, today)).start;
  const week = previousPeriod(periodOf("week", today)).start;
  const [{ data, error }, adventure, tagMap, results, lifts] = await Promise.all([
    supabase.rpc("get_review_data", {
      p_prev_from: previousPeriod(period).start,
      p_from: period.start,
      p_to: period.end,
    }),
    // A review without its last slide is better than no review.
    latest ? getWeeklyAdventure(week, today).catch(() => null) : null,
    latest ? getMyInvitationTagMap() : null,
    getMyLevelResults(),
    getMyLifts(),
  ]);
  if (error || !data) throw new Error("Couldn't load this review.");

  const review = buildReview(data as ReviewData, period, today);
  return (
    <>
      <ReviewSlides
        review={review}
        gains={gainsIn(results, lifts, period.start, period.end)}
        fresh={newPlaces(results, period.start, period.end)}
        quote={review.open ? null : quoteFor(review)}
        adventure={adventure}
        week={week}
        tagMap={tagMap ?? {}}
        today={today}
      />
    </>
  );
}
