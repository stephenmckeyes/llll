// ---------------------------------------------------------------------------
// /reviews/[cadence]/[start] — one review as slides. Reads the raw rows for the
// period + the one before, calculates, and hands the numbers to the viewer.
// ---------------------------------------------------------------------------

import { notFound } from "next/navigation";

import { getMyInvitationTagMap } from "@/app/actions/invitations";
import { getReviewSetup } from "@/app/actions/reviews";
import { getWeeklyAdventure } from "@/app/actions/weekly-adventure";
import { FormPartsProvider } from "@/app/_components/form-parts-context";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { parseFormParts } from "@/lib/domain/form-parts";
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
  const { supabase, profile } = await requireOnboardedUser();
  const { today } = await getReviewSetup();
  const period = parsePeriod(cadence, start, today);
  if (!period) notFound();

  // Only the week that just ended comes with an adventure: it's for the week ahead.
  const lastWeek = cadence === "week" && period.start === previousPeriod(periodOf("week", today)).start;
  const [{ data, error }, adventure, tagMap] = await Promise.all([
    supabase.rpc("get_review_data", {
      p_prev_from: previousPeriod(period).start,
      p_from: period.start,
      p_to: period.end,
    }),
    // A review without its last slide is better than no review.
    lastWeek ? getWeeklyAdventure(period.start, today).catch(() => null) : null,
    lastWeek ? getMyInvitationTagMap() : null,
  ]);
  if (error || !data) throw new Error("Couldn't load this review.");

  return (
    <FormPartsProvider parts={parseFormParts(profile.add_activity_fields)}>
      <ReviewSlides
        review={buildReview(data as ReviewData, period, today)}
        adventure={adventure}
        tagMap={tagMap ?? {}}
        today={today}
      />
    </FormPartsProvider>
  );
}
