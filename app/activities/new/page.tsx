// /activities/new — add an activity.

import Link from "next/link";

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
    <main className="mx-auto flex h-full w-full max-w-xl flex-col gap-6 overflow-y-auto px-6 pt-6">
      <header className="space-y-1">
        <Link
          href="/"
          className="text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          ← Mission
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Add Activity</h1>
      </header>

      <FormPartsProvider parts={parseFormParts(profile.add_activity_fields)}>
        <ActivityForm tagMap={tagMap} todayStr={todayInTimeZone(profile.timezone)} />
      </FormPartsProvider>
    </main>
  );
}
