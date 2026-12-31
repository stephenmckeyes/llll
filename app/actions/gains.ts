"use server";

// What a workout that was just logged changed (lib/domain/gains.ts). Reads only; the
// levels are the caller's own.
// NOTE: "use server" — only async functions may be exported.

import { getMySteps } from "@/app/actions/kit";
import { getMyLevelResults } from "@/app/actions/levels";
import { getMyLifts } from "@/app/actions/strength";
import type { DistUnit } from "@/lib/domain/cardio";
import { gainsFrom, openedBy, type Gains, type NearAdventure } from "@/lib/domain/gains";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { weekOf } from "@/lib/domain/week";
import { allRows } from "@/lib/supabase/all-rows";
import { readHomeCity } from "@/lib/supabase/home-city";
import { readMissionGoal } from "@/lib/supabase/missions";
import { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export async function getGains(completionId: string, unit: DistUnit): Promise<Gains | null> {
  if (!/^[0-9a-f-]{36}$/.test(completionId)) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const [profile, link] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    supabase
      .from("completion_instances")
      .select("activity_instances!inner ( scheduled_for, activities!inner ( mission_id ) )")
      .eq("completion_id", completionId)
      .limit(1)
      .maybeSingle<{ activity_instances: { scheduled_for: string; activities: { mission_id: string | null } } }>(),
  ]);
  if (!link.data) return null;
  const today = todayInTimeZone(profile.data?.timezone);
  const { scheduled_for: day, activities: activity } = link.data.activity_instances;
  const [results, lifts, steps, next, week] = await Promise.all([
    getMyLevelResults(),
    getMyLifts(),
    getMySteps(),
    readMissionGoal(today, activity.mission_id),
    activity.mission_id ? weekSoFar(supabase, user.id, activity.mission_id, day) : null,
  ]);
  const rows = gainsFrom({
    completionId,
    results,
    lifts,
    steps,
    today,
    unit: unit === "mi" ? "mi" : "km",
    mission: next && { name: next.mission.name, goal: next.goal },
  });
  const cardio = rows.length > 0 && results.some((r) => r.id.startsWith(`${completionId}:`));
  const opened = cardio ? await nowInReach(supabase, { completionId, results, steps, today }) : { count: 0, near: [] };
  const mission = week && next?.mission.id === activity.mission_id ? { id: next.mission.id, name: next.mission.name, ...week } : null;
  return rows.length > 0 || opened.count > 0 || mission ? { rows, mission, opened } : null;
}

async function weekSoFar(supabase: Client, userId: string, missionId: string, day: string) {
  const [from, to] = weekOf(day);
  const { data } = await supabase
    .from("activity_instances")
    .select("status, activities!inner ( id )")
    .eq("activities.mission_id", missionId)
    .eq("activities.user_id", userId)
    .gte("scheduled_for", from)
    .lte("scheduled_for", to);
  return { done: (data ?? []).filter((r) => r.status === "completed").length, total: data?.length ?? 0 };
}

async function nowInReach(supabase: Client, x: Pick<Parameters<typeof openedBy>[0], "completionId" | "results" | "steps" | "today">) {
  const [{ data }, { data: done }, city] = await Promise.all([
    allRows((a, z) =>
      supabase
        .from("adventures")
        .select("id, name, category, distance_km, elevation_gain_m, est_duration_minutes, climb_grade, skill_min, skill_max, lat, lng")
        .eq("status", "approved")
        .order("id")
        .range(a, z)
    ),
    supabase.from("adventure_completions").select("adventure_id"),
    readHomeCity(),
  ]);
  const adventures: NearAdventure[] = (data ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    category: a.category,
    distanceKm: a.distance_km === null ? null : Number(a.distance_km),
    elevationGainM: a.elevation_gain_m,
    estDurationMinutes: a.est_duration_minutes,
    climbGrade: a.climb_grade,
    skillMin: a.skill_min,
    skillMax: a.skill_max,
    lat: Number(a.lat),
    lng: Number(a.lng),
  }));
  return openedBy({ ...x, adventures, done: new Set((done ?? []).map((d) => d.adventure_id as string)), city });
}
