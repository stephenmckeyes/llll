// /settings/city — the city that distances are measured from (migration 0124).

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { readHomeCity } from "@/lib/supabase/home-city";

import { SettingsShell } from "../_settings-shell";
import { CitySettings } from "./city-settings";

export default async function CitySettingsPage() {
  await requireOnboardedUser();
  return (
    <SettingsShell title="City">
      <CitySettings initial={await readHomeCity()} />
    </SettingsShell>
  );
}
