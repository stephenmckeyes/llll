// ---------------------------------------------------------------------------
// Goal progress (migrations 0083 + 0093) — shared by the Day view and Grid.
//
// A goal is goal_target per goal_period ('week' Mon–Sun | 'month' | 'total').
//   goal_metric NULL → progress = completed occurrences in the period
//   goal_metric set  → progress = SUM of that logged number (a form Number
//                      answer / a workout exercise's reps or seconds) across
//                      the period's completions (each +1 submission counts)
//
// Only queries when at least one shown activity has a goal, so there is no
// cost otherwise. Server-side (takes the request's Supabase client; RLS
// scopes every read to the viewer's own rows).
// ---------------------------------------------------------------------------

import type { SupabaseClient } from "@supabase/supabase-js";

import { allRows } from "@/lib/supabase/all-rows";
import { endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";

import {
  asCompletionEntry,
  entryMetrics,
  isEntryKind,
  metricValue,
  GOAL_METRIC_RE,
} from "@/lib/domain/entries";

export type GoalPeriod = "week" | "month" | "total";

export type GoalProgress = {
  completed: number;
  target: number;
  period: GoalPeriod;
  /** Value goals: the metric's unit (e.g. "km", "reps"). Absent = a count. */
  unit?: string;
};

export type GoalActivity = {
  id: string;
  goal_target?: number | null;
  goal_period?: string | null;
  goal_metric?: string | null;
};

export function coerceGoalPeriod(p: string | null | undefined): GoalPeriod {
  return p === "month" ? "month" : p === "total" ? "total" : "week";
}

function parseYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Is `day` in the goal's current period (Mon–Sun week, month, or ever)? */
export function inGoalPeriod(day: string, period: GoalPeriod, todayStr: string): boolean {
  if (period === "total") return true;
  if (period === "month") return day.slice(0, 7) === todayStr.slice(0, 7);
  const [from, to] = weekOf(todayStr);
  return day >= from && day <= to;
}

/** The Monday and Sunday around a day. */
export function weekOf(day: string): [string, string] {
  const d = parseYmd(day);
  return [
    format(startOfWeek(d, { weekStartsOn: 1 }), "yyyy-MM-dd"),
    format(endOfWeek(d, { weekStartsOn: 1 }), "yyyy-MM-dd"),
  ];
}

export async function loadGoalProgress(
  supabase: SupabaseClient,
  activities: GoalActivity[],
  todayStr: string
): Promise<Map<string, GoalProgress>> {
  const out = new Map<string, GoalProgress>();
  const specs = new Map<string, { target: number; period: GoalPeriod; metric: string | null }>();
  for (const a of activities) {
    if (specs.has(a.id)) continue;
    const target = a.goal_target ?? null;
    if (!target || target < 1) continue;
    const metric = a.goal_metric && GOAL_METRIC_RE.test(a.goal_metric) ? a.goal_metric : null;
    specs.set(a.id, { target, period: coerceGoalPeriod(a.goal_period), metric });
  }
  if (specs.size === 0) return out;

  const today = parseYmd(todayStr);
  const [wkStart] = weekOf(todayStr);
  const moStart = format(startOfMonth(today), "yyyy-MM-dd");
  const inPeriod = (d: string, p: GoalPeriod) => inGoalPeriod(d, p, todayStr);

  const all = [...specs.entries()];
  const countIds = all.filter(([, s]) => !s.metric).map(([id]) => id);
  const metricIds = all.filter(([, s]) => s.metric).map(([id]) => id);
  const anyTotal = (ids: string[]) => ids.some((id) => specs.get(id)!.period === "total");
  // Lower bound keeps the queries small; a 'total' goal needs all-time rows.
  const lowerBound = wkStart < moStart ? wkStart : moStart;

  const [countRows, metricRows, schemaRows] = await Promise.all([
    countIds.length === 0
      ? Promise.resolve([] as Array<{ activity_id: string; scheduled_for: string }>)
      : (() => {
          const lower = anyTotal(countIds) ? null : lowerBound;
          return allRows((a, z) => {
          let q = supabase
            .from("activity_instances")
            .select("activity_id, scheduled_for")
            .eq("status", "completed")
            .in("activity_id", countIds);
          if (lower) q = q.gte("scheduled_for", lower);
          return q.order("scheduled_for").order("id").range(a, z);
          }).then((r) => (r.data ?? []) as Array<{ activity_id: string; scheduled_for: string }>);
        })(),
    metricIds.length === 0
      ? Promise.resolve([] as unknown[])
      : (() => {
          const lower = anyTotal(metricIds) ? null : lowerBound;
          return allRows((a, z) => {
          let q = supabase
            .from("completion_instances")
            .select(
              "activity_instances!inner ( activity_id, scheduled_for ), completions!inner ( entry, deleted_at )"
            )
            .in("activity_instances.activity_id", metricIds)
            .not("completions.entry", "is", null);
          if (lower) q = q.gte("activity_instances.scheduled_for", lower);
          return q.order("completion_id").order("instance_id").range(a, z);
          }).then((r) => (r.data ?? []) as unknown[]);
        })(),
    metricIds.length === 0
      ? Promise.resolve([] as Array<{ id: string; entry_kind: string | null; entry_schema: unknown }>)
      : supabase
          .from("activities")
          .select("id, entry_kind, entry_schema")
          .in("id", metricIds)
          .then(
            (r) => (r.data ?? []) as Array<{ id: string; entry_kind: string | null; entry_schema: unknown }>
          ),
  ]);

  for (const id of countIds) {
    const s = specs.get(id)!;
    let n = 0;
    for (const r of countRows) if (r.activity_id === id && inPeriod(r.scheduled_for, s.period)) n++;
    out.set(id, { completed: n, target: s.target, period: s.period });
  }

  if (metricIds.length > 0) {
    const sums = new Map<string, number>(metricIds.map((id) => [id, 0]));
    const units = new Map(
      metricIds.map((id) => {
        const row = schemaRows.find((a) => a.id === id);
        const kind = isEntryKind(row?.entry_kind) ? row.entry_kind : null;
        const m = entryMetrics(kind, row?.entry_schema).find((x) => x.key === specs.get(id)!.metric);
        return [id, m?.unit ?? ""] as const;
      })
    );
    type Row = {
      activity_instances: { activity_id: string; scheduled_for: string } | null;
      completions: { entry: unknown; deleted_at: string | null } | null;
    };
    for (const r of metricRows as Row[]) {
      const inst = r.activity_instances;
      if (!inst || !r.completions || r.completions.deleted_at) continue;
      const s = specs.get(inst.activity_id);
      if (!s?.metric || !inPeriod(inst.scheduled_for, s.period)) continue;
      const entry = asCompletionEntry(r.completions.entry);
      const v = entry ? metricValue(entry, s.metric, units.get(inst.activity_id)) : null;
      if (v !== null) sums.set(inst.activity_id, (sums.get(inst.activity_id) ?? 0) + v);
    }
    for (const id of metricIds) {
      const s = specs.get(id)!;
      out.set(id, {
        completed: Math.round((sums.get(id) ?? 0) * 100) / 100,
        target: s.target,
        period: s.period,
        unit: units.get(id) ?? "",
      });
    }
  }
  return out;
}
