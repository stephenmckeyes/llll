"use server";

// The catch-up page: what to do with past days nobody marked. Everything on it is saved
// at once and can be taken back at once. Nothing here pushes a missed day to tomorrow;
// coming back after a gap shouldn't fill today. Nothing is revalidated either, so the
// page keeps its Undo.
// NOTE: "use server" — only async functions may be exported.

import { redirect } from "next/navigation";
import { z } from "zod";

import { invalidateBackfillCache } from "@/lib/domain/backfill";
import { maybeAutoArchive } from "@/lib/domain/completions";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };
const FAILED = { error: "Couldn't save all of that. Try again." };
const ids = z.array(z.string().uuid()).max(20000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const parts = <T,>(all: T[]): T[][] =>
  Array.from({ length: Math.ceil(all.length / 100) }, (_, i) => all.slice(i * 100, i * 100 + 100));

const catchUpSchema = z.object({
  /** Days of repeating activities. */
  done: ids,
  missed: ids,
  /** One-time things, each with all its days. */
  finish: z.array(ids.min(1).max(100)).max(1000),
  drop: z.array(ids.min(1).max(100)).max(1000),
  move: z.array(z.object({ id: z.string().uuid(), from: day })).max(1000),
  today: day,
});
export type CatchUp = z.infer<typeof catchUpSchema>;

export async function saveCatchUp(raw: CatchUp): Promise<{ made: string[] } | { error: string }> {
  const parsed = catchUpSchema.safeParse(raw);
  if (!parsed.success) return FAILED;
  const { done, missed, finish, drop, move, today } = parsed.data;
  const results = await Promise.all([
    settleDays(done, missed),
    ...finish.map(finishOnce),
    ...drop.map(dropOnce),
    ...move.map((m) => moveOnce(m.id, today)),
  ]);
  const failed = results.find((r) => "error" in r);
  if (failed && "error" in failed) return failed;
  return { made: results.flatMap((r) => ("made" in r ? r.made : [])) };
}

/** Takes a `saveCatchUp` back: what it marked is unmarked, what it moved goes back. */
export async function undoCatchUp(raw: CatchUp, made: string[]): Promise<Result> {
  const parsed = catchUpSchema.safeParse(raw);
  if (!parsed.success) return FAILED;
  const { done, missed, finish, drop, move } = parsed.data;
  const once = [...finish, ...drop];
  const first = await unsettleDays([...done, ...missed, ...once.flat()], made);
  if ("error" in first) return first;
  const results = await Promise.all([...once.map((x) => bringBack(x[0])), ...move.map((m) => moveOnce(m.id, m.from))]);
  return results.find((r) => "error" in r) ?? { ok: true };
}

/** Days of repeating activities, all at once: the ones that were done, and the rest as missed. */
async function settleDays(rawDone: unknown, rawMissed: unknown): Promise<{ made: string[] } | { error: string }> {
  const { supabase, user } = await authed();
  const done = ids.safeParse(rawDone);
  const missed = ids.safeParse(rawMissed);
  if (!done.success || !missed.success) return FAILED;

  const made: string[] = [];
  for (const some of parts(done.data)) {
    const { data, error } = await supabase
      .from("activity_instances")
      .select(
        `id, scheduled_for, completion_instances ( completion_id ),
         activities!inner ( user_id, rhythm, scheduled_times, default_skill_tags, default_metrics )`
      )
      .in("id", some)
      .eq("status", "pending")
      .eq("activities.user_id", user.id)
      .returns<
        Array<{
          id: string;
          scheduled_for: string;
          completion_instances: unknown[];
          activities: {
            rhythm: { type: string; count?: number };
            scheduled_times: string[] | null;
            default_skill_tags: string[] | null;
            default_metrics: Record<string, unknown> | null;
          };
        }>
      >();
    if (error) return FAILED;
    const links: Array<{ completion_id: string; instance_id: string }> = [];
    const rows = (data ?? []).flatMap((i) => {
      const a = i.activities;
      // "3 times a week" is done after three.
      const times = a.rhythm.type === "frequency" ? (a.rhythm.count ?? 1) : Math.max(1, a.scheduled_times?.length ?? 1);
      return Array.from({ length: Math.max(0, times - i.completion_instances.length) }, () => {
        const id = crypto.randomUUID();
        links.push({ completion_id: id, instance_id: i.id });
        return {
          id,
          user_id: user.id,
          occurred_at: `${i.scheduled_for}T20:00:00Z`,
          skill_tags: a.default_skill_tags ?? [],
          metrics: a.default_metrics ?? {},
          visibility: "private",
        };
      });
    });
    if (rows.length > 0) {
      const first = await supabase.from("completions").insert(rows);
      if (first.error) return FAILED;
      made.push(...rows.map((r) => r.id));
      const second = await supabase.from("completion_instances").insert(links);
      if (second.error) return FAILED;
    }
    const third = await supabase
      .from("activity_instances")
      .update({ status: "completed" })
      .in("id", (data ?? []).map((i) => i.id));
    if (third.error) return FAILED;
  }
  for (const some of parts(missed.data)) {
    const { error } = await supabase
      .from("activity_instances")
      .update({ status: "missed" })
      .in("id", some)
      .eq("status", "pending");
    if (error) return FAILED;
  }
  return { made };
}

/** Takes a `settleDays` back: every day unmarked again, and only what it made removed. */
async function unsettleDays(rawDays: unknown, rawMade: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const all = ids.safeParse(rawDays);
  const made = ids.safeParse(rawMade);
  if (!all.success || !made.success) return FAILED;
  for (const some of parts(made.data)) {
    const { error } = await supabase.from("completions").delete().in("id", some).eq("user_id", user.id);
    if (error) return FAILED;
  }
  for (const some of parts(all.data)) {
    const { error } = await supabase.from("activity_instances").update({ status: "pending" }).in("id", some);
    if (error) return FAILED;
  }
  return { ok: true };
}

/** A one-time thing goes to another day. */
async function moveOnce(instanceId: string, to: string): Promise<Result> {
  const { supabase, user } = await authed();
  if (!z.string().uuid().safeParse(instanceId).success || !day.safeParse(to).success) return FAILED;
  const { data } = await supabase
    .from("activity_instances")
    .select("activity_id, activities!inner ( rhythm, start_date, end_date )")
    .eq("id", instanceId)
    .maybeSingle<{ activity_id: string; activities: { rhythm: { type: string }; start_date: string; end_date: string | null } }>();
  const a = data?.activities;
  // One day of a longer event can't move without the rest of it.
  if (!data || a?.rhythm.type !== "single" || (a.end_date !== null && a.end_date !== a.start_date)) return FAILED;
  const [first, second] = await Promise.all([
    supabase.from("activity_instances").update({ scheduled_for: to, status: "pending" }).eq("id", instanceId),
    supabase
      .from("activities")
      .update({ start_date: to, end_date: a.end_date === null ? null : to })
      .eq("id", data.activity_id),
  ]);
  if (first.error || second.error) return FAILED;
  invalidateBackfillCache(user.id);
  return { ok: true };
}

/** Not doing it after all. It goes to Past in Total View, not to the bin. */
async function dropOnce(rawIds: unknown): Promise<Result> {
  const { supabase } = await authed();
  const some = ids.safeParse(rawIds);
  if (!some.success || some.data.length === 0 || some.data.length > 100) return FAILED;
  const { data, error } = await supabase
    .from("activity_instances")
    .update({ status: "missed" })
    .in("id", some.data)
    .eq("status", "pending")
    .select("activity_id");
  if (error) return FAILED;
  const activity = data?.[0]?.activity_id as string | undefined;
  if (activity) {
    const { count } = await supabase
      .from("activity_instances")
      .select("id", { count: "exact", head: true })
      .eq("activity_id", activity)
      .eq("status", "pending");
    if (!count) {
      await supabase
        .from("activities")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", activity)
        .eq("rhythm->>type", "single");
    }
  }
  return { ok: true };
}

/** Every past day of a one-time thing, done. */
async function finishOnce(rawIds: unknown): Promise<{ made: string[] } | { error: string }> {
  const some = ids.safeParse(rawIds);
  if (!some.success || some.data.length === 0) return FAILED;
  const res = await settleDays(some.data, []);
  if ("error" in res) return res;
  const { supabase } = await authed();
  await maybeAutoArchive(supabase, some.data[0]);
  return res;
}

/** Finishing or dropping a one-time thing put it away. */
async function bringBack(instanceId: string): Promise<Result> {
  const { supabase } = await authed();
  const { data } = await supabase.from("activity_instances").select("activity_id").eq("id", instanceId).maybeSingle();
  if (!data) return FAILED;
  const { error } = await supabase.from("activities").update({ archived_at: null }).eq("id", data.activity_id);
  return error ? FAILED : { ok: true };
}
