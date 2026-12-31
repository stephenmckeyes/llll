// /activities/new — add an activity. ?start=<key> fills in one of the first-day ones (starters.ts).

import { BackButton } from "@/app/_components/back-button";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { STARTERS } from "@/lib/domain/starters";
import { buildTagMap, computeTagUsage } from "@/lib/domain/tags";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { ActivityForm } from "./activity-form";

export default async function NewActivityPage({ searchParams }: { searchParams: Promise<{ start?: string | string[] }> }) {
  const [{ supabase, profile }, { start }] = await Promise.all([requireOnboardedUser(), searchParams]);
  const [{ data: tagRows }, { data: activityTagRows }] = await Promise.all([
    supabase.from("tags").select("id, name, color").is("archived_at", null),
    supabase.from("activities").select("default_skill_tags").is("archived_at", null),
  ]);
  const tagMap = buildTagMap(
    (tagRows ?? []) as Array<{ id: string; name: string; color: string }>,
    // Puts the tags used most first in the picker.
    computeTagUsage((activityTagRows ?? []) as Array<{ default_skill_tags: string[] | null }>)
  );

  // No bottom padding: the form's button bar has to sit flush against the bottom menu.
  return (
    <main className="mx-auto flex h-full w-full max-w-xl flex-col gap-4 overflow-y-auto px-6 pt-4">
      <header className="flex items-center gap-3">
        <BackButton href="/" label="Calendar" />
        <h1 className="text-2xl font-semibold tracking-tight">Add Activity</h1>
      </header>

      <ActivityForm tagMap={tagMap} todayStr={todayInTimeZone(profile.timezone)} starter={STARTERS.find((s) => s.key === start)} />
    </main>
  );
}
