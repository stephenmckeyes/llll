// ---------------------------------------------------------------------------
// Overlapping times today, and which of them someone said are fine
// (migration 0036). Listed on /notifications.
//
// A user acknowledges an overlapping-schedule pair by inserting a row
// keyed by `${date}|${eventKey1}|${eventKey2}` (lex-sorted so the same
// pair collapses to one row regardless of detection order). Saying it's
// fine on one device drops it everywhere.
// ---------------------------------------------------------------------------

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { findOverlaps, plannedFrom, timesOn, type HourItem } from "@/lib/domain/day-hours";

export async function acknowledgeConflict(
  pairKey: string
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const key = String(pairKey).slice(0, 400);
  if (!key.includes("|")) return { error: "Bad pair key." };

  const { error } = await supabase
    .from("conflict_acknowledgements")
    .upsert({ user_id: user.id, pair_key: key }, {
      onConflict: "user_id,pair_key",
      ignoreDuplicates: true,
    });
  if (error) return { error: error.message };

  revalidatePath("/");
  revalidatePath("/notifications");
  return { ok: true };
}

export type NotificationConflict = {
  pairKey: string;
  date: string;
  a: { name: string; start: string; end: string };
  b: { name: string; start: string; end: string };
};

// Compute today's conflicts (from ALL of the user's active scheduled
// activities for the day), minus anything already acknowledged.
export async function getUnacknowledgedConflictsForDate(
  date: string
): Promise<NotificationConflict[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: instRows }, { data: ackRows }] = await Promise.all([
    supabase
      .from("activity_instances")
      .select(
        `id, planned_on, planned_time, planned_end_time,
         activities (
           id, name, scheduled_times, scheduled_end_times, archived_at
         )`
      )
      .eq("scheduled_for", date),
    supabase
      .from("conflict_acknowledgements")
      .select("pair_key")
      .eq("user_id", user.id),
  ]);

  type Row = {
    id: string;
    planned_on: string | null;
    planned_time: string | null;
    planned_end_time: string | null;
    activities: {
      id: string;
      name: string;
      scheduled_times: string[] | null;
      scheduled_end_times: string[] | null;
      archived_at: string | null;
    } | null;
  };

  const events: HourItem<{ name: string }>[] = [];
  for (const r of ((instRows ?? []) as unknown as Row[])) {
    if (!r.activities || r.activities.archived_at) continue;
    const { name } = r.activities;
    timesOn({ planned: plannedFrom(r), activity: r.activities }, date).forEach((slot, i) =>
      events.push({ ...slot, key: `${r.id}:${i}`, data: { name } })
    );
  }

  const conflicts = findOverlaps(events);
  const acknowledged = new Set(
    ((ackRows ?? []) as Array<{ pair_key: string }>).map((r) => r.pair_key)
  );

  const out: NotificationConflict[] = [];
  for (const c of conflicts) {
    const [x, y] = c.a.key < c.b.key ? [c.a, c.b] : [c.b, c.a];
    const pairKey = `${date}|${x.key}|${y.key}`;
    if (acknowledged.has(pairKey)) continue;
    out.push({
      pairKey,
      date,
      a: { name: c.a.data.name, start: c.a.start, end: c.a.end },
      b: { name: c.b.data.name, start: c.b.start, end: c.b.end },
    });
  }
  return out;
}
