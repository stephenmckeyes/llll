// /settings/city — where they live: the city distances are measured from (migration 0124),
// and the time zone their day starts and ends in.

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { readHomeCity } from "@/lib/supabase/home-city";

import { SettingsShell } from "../_settings-shell";
import { CitySettings } from "./city-settings";
import { TimezoneForm } from "./timezone-form";

export default async function CitySettingsPage() {
  const { profile } = await requireOnboardedUser();
  return (
    <SettingsShell title="City and time zone">
      <CitySettings initial={await readHomeCity()} />
      <TimezoneForm initialTimezone={profile.timezone ?? "UTC"} />
    </SettingsShell>
  );
}
