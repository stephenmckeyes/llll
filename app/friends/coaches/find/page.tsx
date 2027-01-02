// ---------------------------------------------------------------------------
// /friends/coaches/find — the dedicated Find-a-Coach directory page.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { getCoachDirectory } from "@/app/actions/coaches";
import { levelPageName, specialtyOf } from "@/lib/domain/coach-specialties";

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
  const name = levelPageName(level);
  const directory = await getCoachDirectory();

  return (
    <FindCoachView
      key={level}
      directory={directory}
      level={name ? level : null}
      start={specialtyOf(level)}
      back={name ? { href: `/levels/${level}`, name } : { href: "/friends/coaches", name: "Coaches" }}
    />
  );
}
