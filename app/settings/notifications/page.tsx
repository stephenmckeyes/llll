// ---------------------------------------------------------------------------
// /settings/notifications — push notifications for this device (0102) and which
// in-app notices you get (the "new invitation" mute, 0091).
// ---------------------------------------------------------------------------

import { SettingsShell } from "../_settings-shell";
import { getNewInvitationNoticesEnabled } from "@/app/actions/invitations";
import { getLevelNudgeDays } from "@/app/actions/levels";
import { getPushSettings } from "@/app/actions/push";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { InvitationNoticesPicker } from "./invitation-notices-picker";
import { LevelNudgePicker } from "./level-nudge-picker";
import { PushSettings } from "./push-settings";

export default async function NotificationSettingsPage() {
  await requireOnboardedUser();
  const [enabled, push, nudgeDays] = await Promise.all([
    getNewInvitationNoticesEnabled(),
    getPushSettings(),
    getLevelNudgeDays(),
  ]);

  return (
    <SettingsShell title="Notifications">
      <PushSettings publicKey={push.publicKey} initialPrefs={push.prefs} />
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">New invitations</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          When a friend or one of your communities posts an invitation. You&rsquo;ll
          still hear about changes to invitations you&rsquo;ve joined, and who joins
          yours.
        </p>
        <InvitationNoticesPicker initial={enabled} />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Levels to update</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          When a level has had no new result for this long.
        </p>
        <LevelNudgePicker initial={nudgeDays} />
      </section>
    </SettingsShell>
  );
}
