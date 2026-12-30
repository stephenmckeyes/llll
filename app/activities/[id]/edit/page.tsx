// /activities/[id]/edit — the Add Activity screen with an activity already in it.
// ?on=<instance> came from one day of it, so that day can be changed on its own.
// ?back=<path> is where it was opened from.

import { notFound } from "next/navigation";

import { BackButton } from "@/app/_components/back-button";
import { FormPartsProvider } from "@/app/_components/form-parts-context";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { canSplitDay, oneDayInitial, type DayRow } from "@/lib/domain/edit-one-day";
import { parseFormParts } from "@/lib/domain/form-parts";
import { parseYmd } from "@/lib/domain/reviews";
import { buildTagMap } from "@/lib/domain/tags";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import type { CompletionMode } from "@/lib/domain/completion-mode";
import type { Rhythm } from "@/lib/validators/rhythm";

import { EditForm } from "./edit-form";

type Row = {
  id: string;
  name: string;
  notes: string | null;
  place: string | null;
  rhythm: Rhythm;
  priority: number;
  scheduled_times: string[];
  scheduled_end_times: string[] | null;
  default_skill_tags: string[] | null;
  start_date: string;
  end_date: string | null;
  reminders: Array<{ amount: number; unit: string }>;
  track_on_grid: boolean;
  rollover_missed_days: boolean;
  rollover_change_rhythm: boolean;
  auto_archive: boolean;
  pinned: boolean;
  completion_mode: CompletionMode | null;
  entry_kind: "form" | "workout" | null;
  linked_community_activity_id: string | null;
};

const UUID = /^[0-9a-f-]{36}$/i;
const DAY_COLUMNS = "scheduled_for, name, notes, place, planned_on, planned_time, planned_end_time";

export default async function EditActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ on?: string; back?: string }>;
}) {
  const [{ id }, { on, back: rawBack }] = await Promise.all([params, searchParams]);
  const { supabase, user, profile } = await requireOnboardedUser();
  if (!UUID.test(id)) notFound();

  const [{ data }, { data: days }, { data: mine }, { data: tagRows }] = await Promise.all([
    supabase
      .from("activities")
      .select(
        `id, name, notes, place, rhythm, priority, scheduled_times, scheduled_end_times, default_skill_tags,
         start_date, end_date, reminders, track_on_grid, rollover_missed_days, rollover_change_rhythm,
         auto_archive, pinned, completion_mode, entry_kind, linked_community_activity_id`
      )
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle<Row>(),
    // The day it was opened from. Without one, two rows are enough to tell a one-time activity.
    on && UUID.test(on)
      ? supabase.from("activity_instances").select(DAY_COLUMNS).eq("activity_id", id).eq("id", on)
      : supabase.from("activity_instances").select(DAY_COLUMNS).eq("activity_id", id).limit(2),
    supabase.from("profiles").select("priority_activity_id").eq("id", user.id).maybeSingle(),
    supabase.from("tags").select("id, name, color").is("archived_at", null),
  ]);
  if (!data) notFound();

  // Only ever back to a page of this app.
  const back = rawBack && /^\/(?![/\\])/.test(rawBack) ? rawBack : "/";
  const onlyRow = days?.length === 1 ? (days[0] as DayRow) : null;
  const isOneDay = data.rhythm.type === "single" && (data.end_date ?? data.start_date) === data.start_date;
  const activity = {
    ...data,
    scheduled_end_times: data.scheduled_end_times ?? [],
    default_skill_tags: data.default_skill_tags ?? [],
    completion_mode: data.completion_mode ?? undefined,
    is_priority: mine?.priority_activity_id === data.id,
  };
  // A one-time activity can carry its name or time on its one day: show what's really in use.
  const whole = isOneDay && onlyRow ? { ...activity, ...oneDayInitial(activity, onlyRow) } : activity;
  const day = on && onlyRow && !isOneDay ? onlyRow : null;

  return (
    <main className="mx-auto flex h-full w-full max-w-xl flex-col gap-4 overflow-y-auto px-6 pt-4">
      <header className="flex items-center gap-3">
        <BackButton href={back} label="Back" />
        <h1 className="text-2xl font-semibold tracking-tight">Edit</h1>
      </header>
      <FormPartsProvider parts={parseFormParts(profile.add_activity_fields)}>
        <EditForm
          activityId={data.id}
          whole={whole}
          day={
            day && on
              ? {
                  id: on,
                  label: new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(
                    parseYmd(day.scheduled_for)
                  ),
                  canSplit: canSplitDay(data),
                  row: day,
                }
              : null
          }
          tagMap={buildTagMap((tagRows ?? []) as Array<{ id: string; name: string; color: string }>)}
          todayStr={todayInTimeZone(profile.timezone)}
          back={back}
        />
      </FormPartsProvider>
    </main>
  );
}
