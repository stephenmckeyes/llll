// /settings/calendar — what the calendar shows, and connecting it to other calendars.

import { TAGS_ON } from "@/lib/domain/tags";
import { updateCalendarSwitches } from "@/app/actions/appearance";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { SettingsShell } from "../_settings-shell";
import { SwitchList } from "../switch-list";
import { CalendarSync } from "./calendar-sync";
import { DefaultCalendarFilterPicker } from "./default-calendar-filter-picker";

export default async function CalendarSettingsPage() {
  const { supabase, user } = await requireOnboardedUser();
  const [{ data: profile }, { data: tagRows }] = await Promise.all([
    supabase
      .from("profiles")
      .select("ics_token, default_calendar_hidden_tags, calendar_filters")
      .eq("id", user.id)
      .maybeSingle(),
    supabase.from("tags").select("name").is("archived_at", null).order("name"),
  ]);

  return (
    <SettingsShell title="Calendar">
      {TAGS_ON && (
        <SwitchList
          rows={[{ id: "filters", title: "Filters button", hint: "Hide activities by tag, right from the calendar." }]}
          initialOn={profile?.calendar_filters ? ["filters"] : []}
          save={updateCalendarSwitches}
        />
      )}

      <PendingLink
        href="/settings/calendar/import"
        className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-zinc-200 px-4 py-2 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Bring in your calendar</span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">From Google, Outlook, Apple or a file.</span>
        </span>
        <span aria-hidden className="text-zinc-400">›</span>
      </PendingLink>

      {TAGS_ON && <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Tags to hide</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Hidden from the calendar each time you open the app.
        </p>
        <DefaultCalendarFilterPicker
          allTags={(tagRows ?? []).map((t) => t.name as string)}
          initialHidden={(profile?.default_calendar_hidden_tags as string[] | null) ?? []}
        />
      </section>}

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Show Mission in another calendar</h2>
        <CalendarSync initialToken={(profile?.ics_token as string | null) ?? null} />
      </section>
    </SettingsShell>
  );
}
