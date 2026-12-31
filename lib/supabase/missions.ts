import { cache } from "react";

import { parseMissionPlan } from "@/lib/domain/mission";

import { createClient } from "./server";

export type MissionLine = { id: string; name: string; adventureId: string | null; targetDate: string | null };

/** What the signed-in person is getting ready for right now, soonest first. Read once per page load. */
export const readMissions = cache(async (today: string): Promise<MissionLine[]> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("missions")
    .select("id, name, adventure_id, target_date, plan")
    .eq("user_id", user.id)
    .is("archived_at", null)
    .is("done_on", null)
    .order("target_date", { nullsFirst: false })
    .order("created_at");
  if (error) console.error("missions failed:", error.message);
  const rows = (data ?? []) as Array<{ id: string; name: string; adventure_id: string | null; target_date: string | null; plan: unknown }>;
  // Marking the day itself done on the calendar finishes the mission too.
  const due = rows.flatMap((m) => (m.target_date && m.target_date <= today ? (parseMissionPlan(m.plan)?.dayId ?? []) : []));
  const done = new Set<string>();
  if (due.length > 0) {
    const { data: marked } = await supabase.from("activity_instances").select("activity_id").in("activity_id", due).eq("status", "completed");
    for (const r of marked ?? []) done.add(r.activity_id as string);
  }
  return rows
    .filter((m) => !done.has(parseMissionPlan(m.plan)?.dayId ?? ""))
    .map((m) => ({ id: m.id, name: m.name, adventureId: m.adventure_id, targetDate: m.target_date }));
});
