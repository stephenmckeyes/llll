// Where the "Unlabeled" button goes: every past day nobody marked, on one page. One-time
// things get a decision each; the days of repeating ones can be waved through together.

import { BackButton } from "@/app/_components/back-button";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { pastDays, type PendingRow } from "@/lib/domain/unlabeled";
import { allRows } from "@/lib/supabase/all-rows";
import type { Rhythm } from "@/lib/validators/rhythm";

import { CatchUpView } from "./catch-up-view";

export default async function CatchUpPage() {
  const { supabase, user, profile } = await requireOnboardedUser();
  const today = todayInTimeZone(profile.timezone ?? "UTC");
  const { data: activities } = await supabase
    .from("activities")
    .select("id, name, rhythm, start_date, end_date")
    .eq("user_id", user.id)
    .is("archived_at", null)
    .lt("start_date", today)
    .returns<Array<{ id: string; name: string; rhythm: Rhythm; start_date: string; end_date: string | null }>>();
  const byId = new Map((activities ?? []).map((a) => [a.id, a]));
  const { data: rows } = byId.size
    ? await allRows((a, z) =>
        supabase
          .from("activity_instances")
          .select("id, activity_id, scheduled_for")
          .in("activity_id", [...byId.keys()])
          .eq("status", "pending")
          .lt("scheduled_for", today)
          .order("scheduled_for")
          .order("id")
          .range(a, z)
          .returns<PendingRow[]>()
      )
    : { data: [] };
  const groups = pastDays(rows ?? [], new Map([...byId].map(([id, a]) => [id, a.rhythm])), today).map((g) => {
    const a = byId.get(g.activityId)!;
    return { ...g, name: a.name, severalDays: !g.repeats && a.end_date !== null && a.end_date !== a.start_date };
  });

  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 dark:bg-zinc-950">
      <header className="flex flex-col gap-3">
        <BackButton href="/" label="Calendar" />
        <h1 className="text-3xl font-semibold tracking-tight">Catch up</h1>
      </header>
      <CatchUpView groups={groups} today={today} />
    </main>
  );
}
