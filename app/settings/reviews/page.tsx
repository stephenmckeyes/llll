// /settings/reviews — which periodic reviews you get (migration 0103).

import { getReviewSetup } from "@/app/actions/reviews";
import { getWeeklyAdventureOn } from "@/app/actions/weekly-adventure";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { SettingsShell } from "../_settings-shell";
import { CadencePicker } from "./cadence-picker";
import { WeeklyAdventureSwitch } from "./weekly-adventure-switch";

export default async function ReviewSettingsPage() {
  await requireOnboardedUser();
  const [{ cadences }, adventure] = await Promise.all([getReviewSetup(), getWeeklyAdventureOn()]);
  return (
    <SettingsShell title="Reviews">
      <CadencePicker initial={cadences} />
      <WeeklyAdventureSwitch on={adventure} />
      <PendingLink href="/reviews" className="self-start py-2 text-sm underline underline-offset-2">
        See your reviews
      </PendingLink>
    </SettingsShell>
  );
}
