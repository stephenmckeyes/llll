"use server";

// ---------------------------------------------------------------------------
// Structured completions (migration 0092) — Form + Workout activities.
//
// - getActivityEntrySchema: the activity's current form / workout plan
//   (loaded on demand so the calendar queries only carry entry_kind).
// - completeInstanceWithEntry: validate the submitted answers / session log
//   against the CURRENT schema, then log one completion carrying the entry
//   (+ a snapshot of the schema) through the shared logCompletion path.
// - getInstanceEntries / getActivityEntryHistory: read logged entries back
//   (an occurrence's, or an activity's history for the charts).
// - updateCompletionEntry: fix a past form submission (validated against the
//   snapshot it was filled in with).
//
// RLS scopes every read/write to the caller's own rows (owner-only policies
// on activities / activity_instances / completions).
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { logCompletion, maybeAutoArchive } from "@/lib/domain/completions";
import {
  asCompletionEntry,
  isEntryKind,
  parseEntrySchema,
  parseFormAnswers,
  parseWorkoutLog,
  planWithExtras,
  type CompletionEntry,
  type EntryKind,
  type EntrySchema,
  type FormSchema,
  type WorkoutPlan,
} from "@/lib/domain/entries";

type Result = { ok: true } | { error: string };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function getActivityEntrySchema(
  activityId: string,
  instanceId?: string
): Promise<{ kind: EntryKind; schema: EntrySchema } | null> {
  const { supabase } = await requireUser();
  if (instanceId) {
    const { data: day } = await supabase.from("activity_instances").select("workout").eq("id", instanceId).maybeSingle();
    const own = day?.workout ? parseEntrySchema("workout", day.workout) : null;
    if (own?.ok) return { kind: "workout", schema: own.value };
  }
  const { data } = await supabase
    .from("activities")
    .select("entry_kind, entry_schema")
    .eq("id", activityId)
    .maybeSingle();
  const row = data as { entry_kind: string | null; entry_schema: unknown } | null;
  if (!row || !isEntryKind(row.entry_kind)) return null;
  const parsed = parseEntrySchema(row.entry_kind, row.entry_schema);
  return parsed.ok ? { kind: row.entry_kind, schema: parsed.value } : null;
}

/**
 * Complete an occurrence of a Form / Workout activity with what was logged.
 * `payload` is `{ answers }` for a form, `{ sets, startedAt, finishedAt,
 * extras }` for a workout (extras = exercises added during the session).
 */
export async function completeInstanceWithEntry(
  instanceId: string,
  payload: unknown
): Promise<{ ok: true; completionId: string } | { error: string }> {
  const { supabase, user } = await requireUser();

  const { data } = await supabase
    .from("activity_instances")
    .select("id, workout, activities ( entry_kind, entry_schema )")
    .eq("id", instanceId)
    .maybeSingle();
  const row = data as {
    workout: unknown;
    activities: { entry_kind: string | null; entry_schema: unknown } | null;
  } | null;
  // That day's own workout comes first (0134).
  const act = row?.workout ? { entry_kind: "workout", entry_schema: row.workout } : row?.activities;
  if (!act) return { error: "That activity couldn't be found." };
  if (!isEntryKind(act.entry_kind)) {
    return { error: "This activity doesn't have a form or workout." };
  }
  const schema = parseEntrySchema(act.entry_kind, act.entry_schema);
  if (!schema.ok) return { error: schema.error };

  let entry: CompletionEntry;
  const src = (payload && typeof payload === "object" ? payload : {}) as Record<
    string,
    unknown
  >;
  if (act.entry_kind === "form") {
    const formSchema = schema.value as FormSchema;
    const answers = parseFormAnswers(formSchema, src.answers);
    if (!answers.ok) return { error: answers.error };
    entry = { kind: "form", schema: formSchema, answers: answers.value };
  } else {
    const followed = planWithExtras(schema.value as WorkoutPlan, src.extras);
    if (!followed.ok) return { error: followed.error };
    const plan = followed.value;
    const log = parseWorkoutLog(plan, src);
    if (!log.ok) return { error: log.error };
    entry = { kind: "workout", plan, ...log.value };
  }

  const res = await logCompletion(supabase, user.id, {
    instanceIds: [instanceId],
    entry,
  });
  if (!res.ok) return { error: res.error };
  await maybeAutoArchive(supabase, instanceId);
  // Like completeInstance: persist only (no revalidatePath) — callers update
  // optimistically / router.refresh() themselves.
  return { ok: true, completionId: res.completionId };
}

export type LoggedEntry = {
  completionId: string;
  occurredAt: string;
  scheduledFor: string | null;
  entry: CompletionEntry;
};

/** Entries logged on one occurrence (oldest first). */
export async function getInstanceEntries(instanceId: string): Promise<LoggedEntry[]> {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("completion_instances")
    .select("completion_id, activity_instances ( scheduled_for ), completions ( occurred_at, deleted_at, entry )")
    .eq("instance_id", instanceId);
  return toLogged(data);
}

/** Every logged entry for an activity (newest first), for history + charts. */
export async function getActivityEntryHistory(
  activityId: string,
  limit = 200
): Promise<LoggedEntry[]> {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("completion_instances")
    .select(
      "completion_id, activity_instances!inner ( scheduled_for, activity_id ), completions!inner ( occurred_at, deleted_at, entry )"
    )
    .eq("activity_instances.activity_id", activityId)
    .not("completions.entry", "is", null)
    .limit(Math.min(Math.max(limit, 1), 500));
  return toLogged(data).sort((a, b) =>
    (b.scheduledFor ?? b.occurredAt).localeCompare(a.scheduledFor ?? a.occurredAt) ||
    b.occurredAt.localeCompare(a.occurredAt)
  );
}

export type SharedEntryData = {
  kind: EntryKind;
  schema: EntrySchema;
  /** Newest first; empty when the owner doesn't share progress. */
  entries: LoggedEntry[];
};

/** The workout / form of an activity shared WITH the caller, plus what the
 *  owner logged (migration 0101). Null when it has neither. */
export async function getSharedActivityEntries(
  activityId: string
): Promise<SharedEntryData | null> {
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("get_shared_activity_entries", {
    p_activity_id: activityId,
  });
  const row = data as {
    kind: string;
    schema: unknown;
    entries: Array<Omit<LoggedEntry, "entry"> & { entry: unknown }>;
  } | null;
  if (!row || !isEntryKind(row.kind)) return null;
  const schema = parseEntrySchema(row.kind, row.schema);
  if (!schema.ok) return null;
  const entries: LoggedEntry[] = [];
  for (const e of row.entries) {
    const entry = asCompletionEntry(e.entry);
    if (entry) entries.push({ ...e, entry });
  }
  return { kind: row.kind, schema: schema.value, entries };
}

function toLogged(data: unknown): LoggedEntry[] {
  type Row = {
    completion_id: string;
    activity_instances: { scheduled_for: string } | null;
    completions: { occurred_at: string; deleted_at: string | null; entry: unknown } | null;
  };
  const out: LoggedEntry[] = [];
  for (const r of (data ?? []) as Row[]) {
    if (!r.completions || r.completions.deleted_at) continue;
    const entry = asCompletionEntry(r.completions.entry);
    if (!entry) continue;
    out.push({
      completionId: r.completion_id,
      occurredAt: r.completions.occurred_at,
      scheduledFor: r.activity_instances?.scheduled_for ?? null,
      entry,
    });
  }
  return out.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}

/** Edit a past entry, validated against the snapshot it was logged with (so
 *  later edits to the activity's form / plan don't block fixing it).
 *  Form: `payload` = the answers. Workout: `payload` = { sets } (the session's
 *  start/finish times are kept). */
export async function updateCompletionEntry(
  completionId: string,
  payload: unknown
): Promise<Result> {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("completions")
    .select("entry")
    .eq("id", completionId)
    .maybeSingle();
  const current = asCompletionEntry((data as { entry: unknown } | null)?.entry);
  if (!current) return { error: "That entry couldn't be found." };

  let next: CompletionEntry;
  if (current.kind === "form") {
    const parsed = parseFormAnswers(current.schema, payload);
    if (!parsed.ok) return { error: parsed.error };
    next = { ...current, answers: parsed.value };
  } else {
    const src = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
    const parsed = parseWorkoutLog(current.plan, { sets: src.sets });
    if (!parsed.ok) return { error: parsed.error };
    next = { ...current, sets: parsed.value.sets };
  }
  const { error } = await supabase
    .from("completions")
    .update({ entry: next })
    .eq("id", completionId);
  if (error) return { error: error.message };
  return { ok: true };
}
