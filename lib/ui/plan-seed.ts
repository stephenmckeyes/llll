// A workout written in Add Activity, on its way to the workout plan. Kept in this tab only.

import { parseEntrySchema, type WorkoutPlan } from "@/lib/domain/entries";

const KEY = "mission-plan-seed";
export type PlanSeed = { name: string; workout: WorkoutPlan };
/** One that was left behind shouldn't turn up in another plan later. */
const KEEP_MS = 30 * 60_000;

export function keepPlanSeed(seed: PlanSeed) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...seed, at: Date.now() }));
  } catch {
    // No storage here (private window): the plan just starts empty.
  }
}

let read: { raw: string | null; seed: PlanSeed | null } = { raw: null, seed: null };
/** Null when there's none. The same object every time while it's the same one. */
export function planSeed(): PlanSeed | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {}
  if (raw !== read.raw) read = { raw, seed: open(raw) };
  return read.seed;
}
function open(raw: string | null): PlanSeed | null {
  try {
    const d = JSON.parse(raw ?? "null") as (PlanSeed & { at?: number }) | null;
    if (!d || Date.now() - (d.at ?? 0) > KEEP_MS) return null;
    const w = parseEntrySchema("workout", d.workout);
    return w.ok ? { name: String(d.name ?? "").slice(0, 60), workout: w.value as WorkoutPlan } : null;
  } catch {
    return null;
  }
}
export function dropPlanSeed() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}
