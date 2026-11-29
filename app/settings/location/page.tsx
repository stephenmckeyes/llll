// ---------------------------------------------------------------------------
// /settings/location — whether to remember the location you last shared
// (for finding nearby invitations), and the saved spot itself. Stored on
// this device only; Mission never tracks location in the background.
// ---------------------------------------------------------------------------

import { SettingsShell } from "../_settings-shell";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { LocationSettings } from "./location-settings";

export default async function LocationSettingsPage() {
  await requireOnboardedUser();
  return (
    <SettingsShell title="Location">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Mission only uses your location when you choose to share it — tapping
        &ldquo;Use my location&rdquo; or picking a spot on the map. It never
        tracks you in the background.
      </p>
      <LocationSettings />
    </SettingsShell>
  );
}
