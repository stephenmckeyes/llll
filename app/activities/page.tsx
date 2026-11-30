// ---------------------------------------------------------------------------
// /activities — "Total View": every activity (active + archived) in one
// place. The old top-right "Archive" button now lives as a third section
// tab here, in line with Calendar / Grid (see SectionTabs).
//
// The body is a client component (TotalView) that groups the list by
// Status / Tag / Rhythm, filters by Active / Archived, and opens a
// per-activity modal (Edit rhythm / History / Archive · Unarchive /
// Delete). This page just authenticates, fetches the full list + tag
// palette, and hands them down.
// ---------------------------------------------------------------------------

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import {
  isAddActivityDensity,
  type AddActivityDensity,
} from "@/lib/domain/add-activity-density";
import { buildTagMap, computeTagUsage, type TagMap } from "@/lib/domain/tags";

import { DashboardHeader } from "@/app/_components/dashboard-header";
import { SectionTabs } from "@/app/_components/section-tabs";

import type { ActivityRow } from "./activity-detail-modal";
import { TotalView } from "./total-view";

function todayInTimeZone(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default async function ActivitiesPage() {
  // requireOnboardedUser handles both the unauthed → /login bounce and
  // the not-yet-onboarded → /onboarding bounce in one call.
  const { supabase, user, profile } = await requireOnboardedUser();

  const [{ data }, { data: tagRows }] = await Promise.all([
    supabase
      .from("activities")
      .select(
        "id, name, notes, rhythm, start_date, end_date, priority, default_skill_tags, scheduled_times, scheduled_end_times, reminders, archived_at, created_at, track_on_grid, rollover_missed_days, rollover_change_rhythm, auto_archive, pinned, keep_archived"
      ),
    supabase.from("tags").select("id, name, color").is("archived_at", null),
  ]);

  // Bucket by what actually happened (migration 0094): Active = still on
  // the calendar (an upcoming occurrence, or a past-due one awaiting a
  // verdict); Archived = kept on purpose; Past = everything else.
  const todayForBuckets = todayInTimeZone(profile.timezone ?? "UTC");
  const { data: liveData } = await supabase.rpc("get_live_activity_ids", {
    p_today: todayForBuckets,
  });
  const liveIds = new Set(
    ((liveData ?? []) as Array<string | { get_live_activity_ids: string }>).map((r) =>
      typeof r === "string" ? r : r.get_live_activity_ids
    )
  );
  const all = ((data ?? []) as unknown as Array<Omit<ActivityRow, "bucket">>).map(
    (a): ActivityRow => ({
      ...a,
      keep_archived: a.keep_archived ?? false,
      bucket:
        a.archived_at !== null
          ? a.keep_archived
            ? "archived"
            : "past"
          : liveIds.has(a.id)
            ? "active"
            : "past",
    })
  );
  const active = all.filter((a) => a.archived_at === null);
  const pastCount = all.filter((a) => a.bucket === "past").length;
  const keptCount = all.filter((a) => a.bucket === "archived").length;
  const liveCount = all.filter((a) => a.bucket === "active").length;

  // For auto-archived (Past-filter) activities we surface both the
  // originally-scheduled date and the day the user actually completed
  // it — "Scheduled Jul 12 · Completed Jul 15". Only the singles that
  // clutter the Past bucket typically have this pair, but the query
  // is scoped to auto_archive=true anyway so we don't pay for it on
  // the Active or Archived tabs.
  const autoArchivedIds = all
    .filter((a) => a.bucket === "past" && a.rhythm.type === "single")
    .map((a) => a.id);

  const completedByActivityId: Record<string, string> = {};
  if (autoArchivedIds.length > 0) {
    // Fetch each activity's LATEST completion via the instance chain.
    // Query pattern is intentionally denormalized-lite: we accept two
    // fields per row (activity_id + occurred_at) and reduce to a
    // single latest per activity client-side.
    const { data: compRows } = await supabase
      .from("completion_instances")
      .select(
        "instance_id, completions!inner(occurred_at, deleted_at), activity_instances!inner(activity_id)"
      )
      .in("activity_instances.activity_id", autoArchivedIds)
      .is("completions.deleted_at", null);
    // PostgREST types !inner joins as an array even though the join
    // returns a single row per relationship. Cast to unknown-then-Row
    // to bypass Supabase's array wrapper.
    type Row = {
      completions:
        | { occurred_at: string; deleted_at: string | null }
        | Array<{ occurred_at: string; deleted_at: string | null }>
        | null;
      activity_instances:
        | { activity_id: string }
        | Array<{ activity_id: string }>
        | null;
    };
    for (const r of (compRows ?? []) as unknown as Row[]) {
      const c = Array.isArray(r.completions)
        ? r.completions[0]
        : r.completions;
      const ai = Array.isArray(r.activity_instances)
        ? r.activity_instances[0]
        : r.activity_instances;
      if (!c || !ai) continue;
      const aId = ai.activity_id;
      const existing = completedByActivityId[aId];
      if (!existing || c.occurred_at > existing) {
        completedByActivityId[aId] = c.occurred_at;
      }
    }
  }

  // Tag usage counts cover ACTIVE activities only — archived rows
  // shouldn't keep an old tag pinned to the top of the picker.
  const usageByName = computeTagUsage(active);
  const tagMap: TagMap = buildTagMap(
    (tagRows ?? []) as Array<{ id: string; name: string; color: string }>,
    usageByName
  );

  const todayStr = todayInTimeZone(profile.timezone ?? "UTC");
  const density: AddActivityDensity = isAddActivityDensity(
    (profile as { add_activity_density?: string }).add_activity_density
  )
    ? ((profile as { add_activity_density: AddActivityDensity })
        .add_activity_density)
    : "compact";

  return (
    <main className="mx-auto flex h-full w-full max-w-2xl flex-col bg-white px-6 pt-6 dark:bg-zinc-950">
      {/* App-shell for Total View — mirrors Schedule's structure:
            [header shrink-0]
            [scrollable middle flex-1]
            [SectionTabs shrink-0 at bottom]
          Per user spec: "Total view still has options at the top and
          not inverted, fix this to keep consistent with calendar and
          streaks views." */}
      <header className="shrink-0">
        <DashboardHeader userEmail={user.email ?? ""} />
      </header>

      <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto pt-4">
        <p className="text-sm text-zinc-500">
          {liveCount} active · {pastCount} past · {keptCount} archived · {all.length} total
        </p>

        <TotalView
          activities={all}
          tagMap={tagMap}
          density={density}
          completedByActivityId={completedByActivityId}
        />
      </div>

      <div className="shrink-0 border-t border-zinc-200 bg-white pt-2 dark:border-zinc-800 dark:bg-zinc-950 pb-3">
        <SectionTabs active="total" date={todayStr} />
      </div>
    </main>
  );
}
