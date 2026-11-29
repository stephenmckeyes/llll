// ---------------------------------------------------------------------------
// /settings/notifications — which in-app notices you get. Starts with the
// "new invitation" mute (migration 0091); more channels land here later.
// ---------------------------------------------------------------------------

import { SettingsShell } from "../_settings-shell";
import { getNewInvitationNoticesEnabled } from "@/app/actions/invitations";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { InvitationNoticesPicker } from "./invitation-notices-picker";

export default async function NotificationSettingsPage() {
  await requireOnboardedUser();
  const enabled = await getNewInvitationNoticesEnabled();

  return (
    <SettingsShell title="Notifications">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">New invitations</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          When a friend or one of your communities posts an invitation. You&rsquo;ll
          still hear about changes to invitations you&rsquo;ve joined, and who joins
          yours.
        </p>
        <InvitationNoticesPicker initial={enabled} />
      </section>
    </SettingsShell>
  );
}
