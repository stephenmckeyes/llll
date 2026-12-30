// /settings/add-activity — what the Add Activity form shows before "+ More options" (0126).

import { updateAddActivityFields } from "@/app/actions/appearance";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { FORM_PART_LABEL, FORM_PARTS, parseFormParts } from "@/lib/domain/form-parts";

import { SettingsShell } from "../_settings-shell";
import { SwitchList } from "../switch-list";

export default async function AddActivitySettingsPage() {
  const { profile } = await requireOnboardedUser();
  return (
    <SettingsShell title="Add Activity">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The form always starts with a name, Once / Daily / Days per Week, dates, times and
        reminders. Turn on anything else you use often. The rest stays under &ldquo;+ More
        options&rdquo;.
      </p>
      <SwitchList
        rows={FORM_PARTS.map((id) => ({ id, ...FORM_PART_LABEL[id] }))}
        initialOn={parseFormParts(profile.add_activity_fields)}
        save={updateAddActivityFields}
        allLabel="Turn all on"
      />
    </SettingsShell>
  );
}
