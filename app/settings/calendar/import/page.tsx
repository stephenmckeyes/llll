// /settings/calendar/import — bring in what's coming up from Google, Outlook, Apple
// or a file. Also where sign-up and the starter card send people.

import { importEvents, readCalendarLink } from "@/app/actions/import-calendar";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { readImportedIds } from "@/lib/supabase/imported-ids";

import { SettingsShell } from "../../_settings-shell";
import { ImportCalendar } from "./import-calendar";

export default async function ImportCalendarPage() {
  const { supabase, user } = await requireOnboardedUser();
  const [{ data: profile }, known] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    readImportedIds(),
  ]);
  const timeZone = (profile?.timezone as string | null) ?? "UTC";
  return (
    <SettingsShell title="Bring in your calendar">
      <ImportCalendar
        timeZone={timeZone}
        today={todayInTimeZone(timeZone)}
        known={known}
        readLink={readCalendarLink}
        save={importEvents}
      />
    </SettingsShell>
  );
}
