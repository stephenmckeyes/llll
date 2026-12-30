"use server";

// Planning a day: a time, and a place if you like, for one occurrence on one
// day. It never changes the activity's usual ones (migrations 0126, 0128).

import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const planSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z
    .array(
      z.object({
        id: z.uuid(),
        start: time.nullable(),
        end: time.nullable(),
        /** Null goes back to the activity's usual place; left out, it stays as it is. */
        place: z.string().trim().max(120).nullable().optional(),
      })
    )
    .max(200),
});

/** Save the day's times. `start: null` goes back to the activity's usual times. */
export async function planDay(input: z.input<typeof planSchema>): Promise<{ error: string } | { ok: true }> {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { error: "One of those times doesn't look right." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { day, items } = parsed.data;
  const results = await Promise.all(
    items.map((i) =>
      supabase
        .from("activity_instances")
        .update({
          planned_on: i.start ? day : null,
          planned_time: i.start,
          planned_end_time: i.start ? i.end : null,
          ...(i.place === undefined ? {} : { place: i.place || null }),
        })
        .eq("id", i.id)
    )
  );
  const failed = results.find((r) => r.error);
  return failed?.error ? { error: failed.error.message } : { ok: true };
}
