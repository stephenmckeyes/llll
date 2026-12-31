// /settings/add-activity — what the Add Activity form shows before "More options" (0126).

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { parseFormParts } from "@/lib/domain/form-parts";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { SettingsShell } from "../_settings-shell";
import { AddActivitySettings } from "./add-activity-settings";

export default async function AddActivitySettingsPage() {
  const { profile } = await requireOnboardedUser();
  return (
    <SettingsShell title="Add Activity">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Turn on what you use often. The rest stays under &ldquo;+ More options&rdquo;.
      </p>
      <AddActivitySettings
        initial={parseFormParts(profile.add_activity_fields)}
        todayStr={todayInTimeZone(profile.timezone)}
      />
    </SettingsShell>
  );
}
