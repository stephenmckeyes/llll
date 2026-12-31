"use server";

// Looking back at a day (migration 0129): what got done and whether it was worth it,
// and one line for the next day. Private to the person.

import { redirect } from "next/navigation";
import { z } from "zod";

import type { DayItem } from "@/lib/domain/day-review";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };
const FAILED = { error: "Couldn't save that. Try again." };
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Everything done or missed that day, finished one-offs included, its note, and whether
 *  `next` has been planned. `also` = things done that day that belong to a longer stretch
 *  ("3 times a week"). */
export async function getDayReview(
  day: string,
  also: string[],
  next: string
): Promise<{ items: DayItem[]; note: string; planned: boolean }> {
  const nothing = { items: [], note: "", planned: false };
  const parsed = z.object({ day: daySchema, also: z.array(z.uuid()).max(100), next: daySchema }).safeParse({ day, also, next });
  if (!parsed.success) return nothing;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return nothing;
  const rows = () =>
    supabase
      .from("activity_instances")
      .select("id, name, status, glad, activities!inner ( name, user_id )")
      .eq("activities.user_id", user.id);
  const [onDay, longer, note, plan] = await Promise.all([
    rows().eq("scheduled_for", day).in("status", ["completed", "missed"]).order("id").limit(200),
    also.length > 0 ? rows().in("id", also).order("id") : { data: [] },
    supabase.from("day_notes").select("better").eq("user_id", user.id).eq("day", day).maybeSingle(),
    supabase.from("day_notes").select("planned_at").eq("user_id", user.id).eq("day", next).maybeSingle(),
  ]);
  const seen = new Map<string, DayItem>();
  type Row = { id: string; name: string | null; status: "completed" | "missed"; glad: boolean | null; activities: { name: string } };
  for (const r of [...(onDay.data ?? []), ...(longer.data ?? [])] as unknown as Row[])
    seen.set(r.id, { id: r.id, name: r.name ?? r.activities.name, status: r.status === "missed" ? "missed" : "completed", glad: r.glad });
  return {
    items: [...seen.values()],
    note: (note.data as { better: string | null } | null)?.better ?? "",
    planned: !!(plan.data as { planned_at: string | null } | null)?.planned_at,
  };
}

export async function setGlad(instanceId: string, glad: boolean | null): Promise<Result> {
  const parsed = z.object({ id: z.uuid(), glad: z.boolean().nullable() }).safeParse({ id: instanceId, glad });
  if (!parsed.success) return FAILED;
  const { supabase } = await authed();
  const { error } = await supabase.from("activity_instances").update({ glad: parsed.data.glad }).eq("id", parsed.data.id);
  return error ? FAILED : { ok: true };
}

/** An empty line takes the note away. */
export async function saveDayNote(day: string, text: string): Promise<Result> {
  const parsed = z.object({ day: daySchema, text: z.string().trim().max(300) }).safeParse({ day, text });
  if (!parsed.success) return FAILED;
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("day_notes")
    .upsert(
      { user_id: user.id, day, better: parsed.data.text || null, updated_at: new Date().toISOString() },
      { onConflict: "user_id,day" }
    );
  return error ? FAILED : { ok: true };
}
