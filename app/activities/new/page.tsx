// /activities/new — add an activity.

import { BackButton } from "@/app/_components/back-button";
import { FormPartsProvider } from "@/app/_components/form-parts-context";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { parseFormParts } from "@/lib/domain/form-parts";
import { buildTagMap, computeTagUsage } from "@/lib/domain/tags";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import { ActivityForm } from "./activity-form";

export default async function NewActivityPage() {
  const { supabase, profile } = await requireOnboardedUser();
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

      <FormPartsProvider parts={parseFormParts(profile.add_activity_fields)}>
        <ActivityForm tagMap={tagMap} todayStr={todayInTimeZone(profile.timezone)} />
      </FormPartsProvider>
    </main>
  );
}
