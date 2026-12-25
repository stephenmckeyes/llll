// ---------------------------------------------------------------------------
// /settings/notifications — push notifications for this device (0102) and which
// in-app notices you get (the "new invitation" mute, 0091).
// ---------------------------------------------------------------------------

import { SettingsShell } from "../_settings-shell";
import { getNewInvitationNoticesEnabled } from "@/app/actions/invitations";
import { getPushSettings } from "@/app/actions/push";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { InvitationNoticesPicker } from "./invitation-notices-picker";
import { PushSettings } from "./push-settings";

export default async function NotificationSettingsPage() {
  await requireOnboardedUser();
  const [enabled, push] = await Promise.all([
    getNewInvitationNoticesEnabled(),
    getPushSettings(),
  ]);

  return (
    <SettingsShell title="Notifications">
      <PushSettings publicKey={push.publicKey} initialPrefs={push.prefs} />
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
