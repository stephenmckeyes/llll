"use server";

// Looking back at a day (migration 0129): what got done and whether it was worth it,
// and one line for the next day. Private to the person.

import { redirect } from "next/navigation";
import { z } from "zod";

import type { DoneItem } from "@/lib/domain/day-review";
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

/** Everything finished that day, finished one-offs included, and its note. `also` = things
 *  done that day that belong to a longer stretch ("3 times a week"). */
export async function getDayReview(day: string, also: string[]): Promise<{ done: DoneItem[]; note: string }> {
  const parsed = z.object({ day: daySchema, also: z.array(z.uuid()).max(100) }).safeParse({ day, also });
  if (!parsed.success) return { done: [], note: "" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { done: [], note: "" };
  const rows = () =>
    supabase
      .from("activity_instances")
      .select("id, name, glad, activity_id, activities!inner ( name, user_id )")
      .eq("activities.user_id", user.id);
  const [onDay, longer, note] = await Promise.all([
    rows().eq("scheduled_for", day).eq("status", "completed").order("id").limit(200),
    also.length > 0 ? rows().in("id", also).order("id") : { data: [] },
    supabase.from("day_notes").select("better").eq("user_id", user.id).eq("day", day).maybeSingle(),
  ]);
  const seen = new Map<string, DoneItem>();
  type Row = { id: string; name: string | null; glad: boolean | null; activity_id: string; activities: { name: string } };
  for (const r of [...(onDay.data ?? []), ...(longer.data ?? [])] as unknown as Row[])
    seen.set(r.id, { id: r.id, activityId: r.activity_id, name: r.name ?? r.activities.name, glad: r.glad });
  return { done: [...seen.values()], note: (note.data as { better: string } | null)?.better ?? "" };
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
  const { error } = parsed.data.text
    ? await supabase
        .from("day_notes")
        .upsert(
          { user_id: user.id, day, better: parsed.data.text, updated_at: new Date().toISOString() },
          { onConflict: "user_id,day" }
        )
    : await supabase.from("day_notes").delete().eq("user_id", user.id).eq("day", day);
  return error ? FAILED : { ok: true };
}
