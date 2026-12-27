"use server";

// ---------------------------------------------------------------------------
// Sleep and nutrition logs behind /levels (migration 0110). Private.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isClock, lastWeek, type HealthLog } from "@/lib/domain/health";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** The last 7 days that have something logged. */
export async function getHealthWeek(today: string): Promise<HealthLog[]> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("health_logs")
    .select("day, asleep, awake, servings")
    .eq("user_id", user.id)
    .gte("day", lastWeek(today)[0])
    .lte("day", today);
  if (error) console.error("health_logs failed:", error.message);
  return (data ?? []) as HealthLog[];
}

const validDay = (day: unknown): day is string => {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  // Any time zone's today, and the week behind it.
  return t <= Date.now() + 86400000 && t >= Date.now() - 9 * 86400000;
};

async function save(day: string, values: Partial<HealthLog>): Promise<Result> {
  if (!validDay(day)) return { error: "Pick a day in the last week." };
  const { supabase, user } = await authed();
  const { error } = await supabase
    .from("health_logs")
    .upsert({ user_id: user.id, day, ...values }, { onConflict: "user_id,day" });
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}

/** Both null clears the night. */
export async function saveNight(day: string, asleep: string | null, awake: string | null): Promise<Result> {
  if (asleep === null && awake === null) return save(day, { asleep, awake });
  if (!isClock(asleep) || !isClock(awake) || asleep === awake)
    return { error: "Add when you fell asleep and when you woke up." };
  return save(day, { asleep, awake });
}

export async function saveServings(day: string, servings: number | null): Promise<Result> {
  if (servings !== null && (!Number.isInteger(servings) || servings < 0 || servings > 30))
    return { error: "Add a number from 0 to 30." };
  return save(day, { servings });
}
