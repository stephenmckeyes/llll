"use server";

// Planning a day: a time for one occurrence on one day (migration 0126), where it
// happens (0128, 0129), and the one activity that comes first.

import { redirect } from "next/navigation";
import { z } from "zod";

import { placeToSave, tallyGlad, type GladTally } from "@/lib/domain/day-review";
import { addDaysTo } from "@/lib/domain/health";
import { createClient } from "@/lib/supabase/server";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const planSchema = z.object({
  day,
  items: z
    .array(
      z.object({
        id: z.uuid(),
        start: time.nullable(),
        end: time.nullable(),
        /** Only when it was changed; see `placeToSave` for where it goes. */
        place: z.string().trim().max(120).optional(),
      })
    )
    .max(200),
  /** The activity to put first every day; null takes the mark off, left out changes nothing. */
  priority: z.uuid().nullable().optional(),
  /** Saved from Plan, so the day counts as planned (0132), changes or not. */
  whole: z.boolean().optional(),
});

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Save the day's times. `start: null` goes back to the activity's usual times. */
export async function planDay(input: z.input<typeof planSchema>): Promise<{ error: string } | { ok: true }> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { error: "One of those times doesn't look right." };
  const { supabase, user } = await authed();
  const { day, items, priority, whole } = parsed.data;

  const placed = items.filter((i) => i.place !== undefined).map((i) => i.id);
  const usual = new Map<string, { id: string; place: string | null; rhythm: { type: string } }>();
  if (placed.length > 0) {
    const { data, error } = await supabase
      .from("activity_instances")
      .select("id, activities!inner ( id, place, rhythm )")
      .in("id", placed);
    if (error) return { error: error.message };
    for (const r of (data ?? []) as unknown as Array<{ id: string; activities: { id: string; place: string | null; rhythm: { type: string } } }>)
      usual.set(r.id, r.activities);
  }

  const results = await Promise.all(
    items.flatMap((i) => {
      const act = i.place === undefined ? undefined : usual.get(i.id);
      const to = act && placeToSave(i.place!, { place: act.place, repeats: act.rhythm.type !== "single" });
      return [
        supabase
          .from("activity_instances")
          .update({
            planned_on: i.start ? day : null,
            planned_time: i.start,
            planned_end_time: i.start ? i.end : null,
            ...(to ? { place: to.day } : {}),
          })
          .eq("id", i.id),
        ...(act && to && to.activity !== undefined
          ? [supabase.from("activities").update({ place: to.activity }).eq("id", act.id).eq("user_id", user.id)]
          : []),
      ];
    })
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: failed.error.message };

  if (priority !== undefined) {
    if (priority) {
      const { data: own } = await supabase.from("activities").select("id").eq("id", priority).eq("user_id", user.id).maybeSingle();
      if (!own) return { error: "Couldn't find that activity." };
    }
    const { error } = await supabase.from("profiles").update({ priority_activity_id: priority }).eq("id", user.id);
    if (error) return { error: error.message };
  }
  if (whole) {
    const { error } = await supabase
      .from("day_notes")
      .upsert({ user_id: user.id, day, planned_at: new Date().toISOString() }, { onConflict: "user_id,day" });
    if (error) console.error("planned_at failed", error.message);
  }
  return { ok: true };
}

/** What earlier reviews say that helps plan a day: the line written the night before,
 *  and how often each thing was worth it. */
export async function getPlanHints(forDay: string): Promise<{ note: string | null; glad: GladTally }> {
  const parsed = day.safeParse(forDay);
  if (!parsed.success) return { note: null, glad: {} };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { note: null, glad: {} };
  const [{ data: note }, { data: rows }] = await Promise.all([
    supabase.from("day_notes").select("better").eq("user_id", user.id).eq("day", addDaysTo(parsed.data, -1)).maybeSingle(),
    supabase
      .from("activity_instances")
      .select("activity_id, glad, activities!inner ( user_id )")
      .eq("activities.user_id", user.id)
      .not("glad", "is", null)
      .order("scheduled_for", { ascending: false })
      .limit(500),
  ]);
  return {
    note: (note as { better: string | null } | null)?.better ?? null,
    glad: tallyGlad((rows ?? []) as Array<{ activity_id: string; glad: boolean | null }>),
  };
}
