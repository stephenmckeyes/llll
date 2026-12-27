"use server";

// Marks repeating activities' unanswered days from over a week ago as missed.
// Nothing rolls over, and one-time activities are left alone.
// NOTE: "use server" — only async functions may be exported.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { oldUnlabeled } from "@/lib/domain/unlabeled";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { createClient } from "@/lib/supabase/server";
import type { Rhythm } from "@/lib/validators/rhythm";

export async function clearOldUnlabeled(): Promise<{ cleared: number } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: activities }] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    supabase
      .from("activities")
      .select("id, rhythm")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .or("completion_mode.is.null,completion_mode.eq.mark"),
  ]);
  const today = todayInTimeZone((profile as { timezone: string | null } | null)?.timezone ?? "UTC");
  const rhythms = new Map((activities ?? []).map((a) => [a.id as string, a.rhythm as Rhythm]));
  if (rhythms.size === 0) return { cleared: 0 };

  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("activity_instances")
      .select("id, activity_id, scheduled_for")
      .in("activity_id", [...rhythms.keys()])
      .eq("status", "pending")
      .lt("scheduled_for", today)
      .order("id")
      .range(from, from + 999);
    if (error) return { error: "Couldn't clear those. Try again." };
    ids.push(...oldUnlabeled(data ?? [], rhythms, today).map((r) => r.id));
    if ((data ?? []).length < 1000) break;
  }
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await supabase
      .from("activity_instances")
      .update({ status: "missed" })
      .in("id", ids.slice(i, i + 100))
      .eq("status", "pending");
    if (error) return { error: "Couldn't clear all of those. Try again." };
  }
  revalidatePath("/notifications");
  return { cleared: ids.length };
}
