// ---------------------------------------------------------------------------
// /today — where an activity notification lands: the tapped activity first,
// one tap to complete, then whatever else is left today. Deliberately light
// (one query) so it opens fast from the lock screen.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import type { Today } from "@/lib/domain/today";

import { TodayList } from "./today-list";

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase } = await requireOnboardedUser();
  const { i } = await searchParams;
  const { data, error } = await supabase.rpc("get_my_today");
  if (error || !data) throw new Error("Couldn't load today.");
  const today = data as Today;
  const first = today.items.filter((x) => x.instance === i);

  return (
    <TodayList
      // A second tapped notice reuses this page: start it fresh.
      key={typeof i === "string" ? i : ""}
      day={today.day}
      items={[...first, ...today.items.filter((x) => x.instance !== i)]}
      tapped={first[0]?.instance ?? null}
    />
  );
}
