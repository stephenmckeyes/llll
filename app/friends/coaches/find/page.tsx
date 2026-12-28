// ---------------------------------------------------------------------------
// /friends/coaches/find — the dedicated Find-a-Coach directory page.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { getAcknowledgments } from "@/app/actions/agreements";
import { getCoachDirectory, getMyCoaches } from "@/app/actions/coaches";
import { levelName, specialtyOf } from "@/lib/domain/coach-specialties";

import { FindCoachView } from "./find-view";

export default async function FindCoachPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string | string[] }>;
}) {
  await requireOnboardedUser();
  // ?level= is the Levels page someone came from: its coaches, and the way back.
  const { level: raw } = await searchParams;
  const level = typeof raw === "string" ? raw : "";
  const name = levelName(level);
  const [directory, myCoaches, acks] = await Promise.all([
    getCoachDirectory(),
    getMyCoaches(),
    getAcknowledgments(),
  ]);
  const engagedIds = myCoaches
    .filter((c) => c.status === "active")
    .map((c) => c.otherUserId);

  return (
    <FindCoachView
      key={level}
      directory={directory}
      engagedIds={engagedIds}
      acks={acks}
      start={specialtyOf(level)}
      back={name ? { href: `/levels/${level}`, name } : { href: "/friends/coaches", name: "Coaches" }}
    />
  );
}
