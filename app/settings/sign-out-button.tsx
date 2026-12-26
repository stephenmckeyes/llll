"use client";

import { signOut } from "@/app/actions/auth";
import { removePushSubscription } from "@/app/actions/push";

// Signs out, and first stops push on this device so the last person's
// reminders and messages don't keep arriving on it.
export function SignOutButton() {
  return (
    <form
      action={async () => {
        try {
          const reg = await navigator.serviceWorker?.getRegistration("/");
          // Activity names shouldn't stay on the lock screen either.
          for (const n of (await reg?.getNotifications()) ?? []) n.close();
          const sub = await reg?.pushManager?.getSubscription();
          if (sub) {
            await removePushSubscription(sub.endpoint);
            await sub.unsubscribe();
          }
        } catch {
          // Signing out matters more; carry on.
        }
        await signOut();
      }}
    >
      <button
        type="submit"
        className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-zinc-950 dark:text-red-400 dark:hover:bg-red-950"
      >
        Sign out
      </button>
    </form>
  );
}
