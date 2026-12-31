// /adventures/gear — tick what you own or can borrow. Adventures then show what
// you still need, and can be filtered to what your gear covers.

import { getMyGear } from "@/app/actions/kit";
import { NotificationBell } from "@/app/_components/notification-bell";
import { BackButton } from "@/app/_components/back-button";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { GearView } from "./gear-view";

export default async function GearPage() {
  await requireOnboardedUser();
  const gear = await getMyGear();
  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-4 bg-white p-6 pb-28 dark:bg-zinc-950">
      <div className="flex items-center justify-between gap-3">
        <BackButton href="/adventures" label="Adventures" />
        <NotificationBell />
      </div>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">My gear</h1>
        <p className="mt-1 text-sm text-zinc-500">Tick what you own, or can easily borrow or rent. Only you see this.</p>
      </div>
      <GearView initial={gear} />
    </main>
  );
}
