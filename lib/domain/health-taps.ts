// ---------------------------------------------------------------------------
// What's marked on the calendar fills in the Sleep and Nutrition pages, as far as it says:
// two of three meals is two thirds of a day, and in bed on time but up late is half a night.
// What someone fills in on the page itself always wins (app/actions/health.ts). Worked out
// when it's read, so unmarking something takes it back. Pure + tested.
// ---------------------------------------------------------------------------

import { asCompletionEntry } from "./entries";
import { addDaysTo, isClock, toClock, toMin } from "./health";
import { EAT_MEALS, FOLLOW_DAILY, mealsOn, type FoodDay, type NutritionPlan } from "./nutrition";
import { FALL_ASLEEP, LOG_SLEEP, NIGHT, PAIR, type SleepLog } from "./sleep";

/** One day of one of those activities. */
export type Tap = {
  kind: string;
  day: string;
  status: string;
  /** How many of its times that day were done, out of how many. */
  done: number;
  of: number;
  /** What was filled in, when it asks. */
  entry?: unknown;
};

export const FILLS = [EAT_MEALS, FOLLOW_DAILY, NIGHT, LOG_SLEEP, ...PAIR];

export function foodFromTaps(taps: Tap[], plan: NutritionPlan | null, today: string): FoodDay[] {
  const days = new Map<string, FoodDay>();
  for (const t of taps) {
    if (t.kind === FOLLOW_DAILY && (t.status === "completed" || t.status === "missed") && !days.get(t.day)?.meals)
      days.set(t.day, { day: t.day, score: t.status === "completed" ? 1 : 0, swap: null });
    if (t.kind !== EAT_MEALS || (t.done === 0 && t.status === "pending")) continue;
    // Fewer meals are planned on some days than on others.
    const of = Math.max(1, Math.min(t.of, (plan && mealsOn(plan, t.day)) || t.of));
    const done = t.status === "completed" ? of : Math.min(of, t.done);
    days.set(t.day, {
      day: t.day,
      score: done / of,
      swap: null,
      meals: { done, of },
      // There's more of today to come.
      ...(t.status === "pending" && t.day >= today && done < of ? { open: true as const } : {}),
    });
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** `bed` = their bedtime: one after midnight is already on the day they wake up. */
export function sleepFromTaps(taps: Tap[], bed: string | null): SleepLog[] {
  const days = new Map<string, SleepLog>();
  const none = (day: string): SleepLog => ({ day, bed: null, asleep: null, awake: null, fall_asleep_min: null });
  const marked = (t: Tap) => (t.status === "completed" ? true : t.status === "missed" ? false : null);
  const put = (day: string, tapped: Partial<NonNullable<SleepLog["tapped"]>>) =>
    days.set(day, { ...none(day), tapped: { bed: null, up: null, ...days.get(day)?.tapped, ...tapped } });
  for (const t of taps) {
    const ok = marked(t);
    if (ok === null) continue;
    if (t.kind === NIGHT) put(t.day, { bed: ok, up: ok });
    if (t.kind === PAIR[0]) put(bed && toMin(bed) < 720 ? t.day : addDaysTo(t.day, 1), { bed: ok });
    if (t.kind === PAIR[1]) put(t.day, { up: ok });
  }
  // The times themselves say more than a tap does.
  for (const t of taps) {
    if (t.kind !== LOG_SLEEP) continue;
    const e = asCompletionEntry(t.entry);
    if (e?.kind !== "form") continue;
    const { bed: down, up, fall } = e.answers;
    if (!isClock(down) || !isClock(up) || down === up) continue;
    const min = FALL_ASLEEP.find((x) => x.label === fall)?.min ?? null;
    // Skipped: most people take about 15.
    days.set(t.day, { day: t.day, bed: down, awake: up, fall_asleep_min: min, asleep: toClock(toMin(down) + (min ?? 15)), calendar: true });
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** What was said on the page, and the calendar for the days it says nothing about. */
export const saidFirst = <T extends { day: string }>(said: T[], tapped: T[]): T[] => {
  const known = new Set(said.map((d) => d.day));
  return [...said, ...tapped.filter((d) => !known.has(d.day))];
};
