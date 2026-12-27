// ---------------------------------------------------------------------------
// Sleep and nutrition on /levels: a status against the ideal, never a level
// (docs/LEVELS.md). Sleep = a short check-in each morning; nutrition = a check of
// nine food habits once a week. Either can suggest ONE change to try for two
// weeks. Days with nothing logged are left out, not failed. Pure + tested.
// ---------------------------------------------------------------------------

export type HealthKey = "sleep" | "nutrition";
export type HealthLog = {
  /** YYYY-MM-DD; a night belongs to the day you wake up. */
  day: string;
  asleep: string | null;
  awake: string | null;
  /** 1–5. */
  rested: number | null;
  protein_g: number | null;
};

export const HEALTH: Array<{ key: HealthKey; name: string; emoji: string }> = [
  { key: "sleep", name: "Sleep", emoji: "😴" },
  { key: "nutrition", name: "Nutrition", emoji: "🥦" },
];
export const healthFor = (key: string) => HEALTH.find((h) => h.key === key) ?? null;

export const SLEEP_GOAL_MIN = 7 * 60;
export const CHANGE_DAYS = 14;
/** Nights needed before suggesting anything. */
export const MIN_NIGHTS = 4;

export const isClock = (v: unknown): v is string =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toClock = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function minutesAsleep(l: Pick<HealthLog, "asleep" | "awake">): number | null {
  if (!l.asleep || !l.awake || l.asleep === l.awake) return null;
  return (toMin(l.awake) - toMin(l.asleep) + 1440) % 1440;
}

export const formatSleep = (min: number) =>
  min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;

/** The most times that fit in one hour, across midnight too. */
export function withinAnHour(times: string[]): number {
  const m = times.map(toMin);
  return Math.max(0, ...m.map((start) => m.filter((x) => (x - start + 1440) % 1440 <= 60).length));
}

/** The middle clock time, measured from noon (so 23:30 and 00:30 are neighbors)
 *  or from midnight for waking up. */
export function middleTime(times: string[], from: "noon" | "midnight"): string {
  const shift = from === "noon" ? 720 : 0;
  const m = times.map((t) => (toMin(t) - shift + 1440) % 1440).sort((a, b) => a - b);
  return toClock(m[Math.floor((m.length - 1) / 2)] + shift);
}

export const addDaysTo = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** The 7 days ending today, oldest first. */
export const lastWeek = (today: string): string[] => Array.from({ length: 7 }, (_, i) => addDaysTo(today, i - 6));

/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDaysTo(day, -dow);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// ---- Sleep -----------------------------------------------------------------

export type SleepMeasure = {
  key: "enough" | "regular" | "rested";
  name: string;
  /** What you did, e.g. "6 h 40 min a night". */
  yours: string;
  ideal: string;
  met: boolean;
};
export type SleepStatus = {
  nights: number;
  /** Met 7 hours, per day of the last week; null = nothing logged. */
  days: Array<{ day: string; met: boolean | null }>;
  measures: SleepMeasure[];
  averageMin: number;
  averageRested: number | null;
};

export function sleepStatus(logs: HealthLog[], days: string[]): SleepStatus | null {
  const byDay = new Map(logs.map((l) => [l.day, l]));
  const nights = days.flatMap((d) => {
    const l = byDay.get(d);
    const min = l ? minutesAsleep(l) : null;
    return l && min !== null ? [{ l, min }] : [];
  });
  if (nights.length === 0) return null;
  const averageMin = Math.round(mean(nights.map((n) => n.min))! / 5) * 5;
  const averageRested = mean(nights.flatMap((n) => (n.l.rested === null ? [] : [n.l.rested])));
  const regular = withinAnHour(nights.map((n) => n.l.awake!));
  const measures: SleepMeasure[] = [
    { key: "enough", name: "Enough", yours: `${formatSleep(averageMin)} a night`, ideal: "7 h or more", met: averageMin >= SLEEP_GOAL_MIN },
  ];
  if (nights.length > 1)
    measures.push({
      key: "regular",
      name: "Regular",
      yours: `Up within the same hour ${regular} of ${nights.length} days`,
      ideal: "Nearly every day",
      met: regular >= nights.length - 1,
    });
  if (averageRested !== null)
    measures.push({
      key: "rested",
      name: "Rested",
      yours: `${averageRested.toFixed(1)} of 5`,
      ideal: "4 or more",
      met: averageRested >= 4,
    });
  return {
    nights: nights.length,
    days: days.map((day) => {
      const l = byDay.get(day);
      const min = l ? minutesAsleep(l) : null;
      return { day, met: min === null ? null : min >= SLEEP_GOAL_MIN };
    }),
    measures,
    averageMin,
    averageRested,
  };
}

// ---- Food habits -------------------------------------------------------------

/** Answers run from furthest to on target (index 2). */
export type Habit = {
  key: string;
  name: string;
  options: [string, string, string];
  /** What to put on the calendar. */
  change: string;
};

// In the order a change is suggested when several are equally far off.
export const HABITS: Habit[] = [
  { key: "vegetables", name: "Vegetables a day (handfuls)", options: ["0–1", "2", "3+"], change: "Eat one more handful of vegetables" },
  { key: "sugary", name: "Sugary drinks a week", options: ["4+", "2–3", "0–1"], change: "Have water instead of a sugary drink" },
  { key: "whole", name: "Whole grains instead of white", options: ["Rarely", "Sometimes", "Mostly"], change: "Pick a whole grain once today" },
  { key: "beans", name: "Days with beans, lentils or nuts", options: ["0–1", "2–3", "4+"], change: "Have a handful of beans, lentils or nuts" },
  { key: "fruit", name: "Fruit a day (pieces)", options: ["0", "1", "2+"], change: "Eat one more piece of fruit" },
  { key: "processed", name: "Processed meat a week (bacon, deli, hot dogs)", options: ["4+", "2–3", "0–1"], change: "Skip processed meat today" },
  { key: "sweets", name: "Days with sweets or pastries", options: ["5–7", "3–4", "0–2"], change: "Swap a sweet for fruit or nuts" },
  { key: "fish", name: "Fish, or walnuts, flax or chia, a week", options: ["0", "1", "2+"], change: "Plan a fish, walnut, flax or chia meal this week" },
  { key: "alcohol", name: "Alcoholic drinks a week", options: ["7+", "3–6", "0–2"], change: "Make today alcohol-free" },
];
export type FoodAnswers = Record<string, number>;
export type FoodCheck = { week: string; answers: FoodAnswers };

export const isFoodAnswers = (v: unknown): v is FoodAnswers =>
  !!v &&
  typeof v === "object" &&
  Object.keys(v).length === HABITS.length &&
  HABITS.every((h) => [0, 1, 2].includes((v as FoodAnswers)[h.key]));

export const onTarget = (a: FoodAnswers) => HABITS.filter((h) => a[h.key] === 2).length;

/** Habits short of target, furthest first. */
export const habitsToWorkOn = (a: FoodAnswers): Habit[] =>
  HABITS.filter((h) => a[h.key] < 2).sort((x, y) => a[x.key] - a[y.key]);

// ---- One change at a time ------------------------------------------------------

export type Change = { kind: string; name: string; why: string; time: string | null };
export type OpenChange = { id: string; area: HealthKey; kind: string; start_day: string; end_day: string };

/** Sleep changes worth trying, the best one for the weakest measure first. */
export function sleepChanges(logs: HealthLog[], today: string): Change[] {
  const days = lastWeek(today);
  const s = sleepStatus(logs, days);
  if (!s || s.nights < MIN_NIGHTS) return [];
  const nights = logs.filter((l) => days.includes(l.day) && minutesAsleep(l) !== null);
  const met = (k: string) => s.measures.find((m) => m.key === k)?.met ?? true;
  const wake = middleTime(nights.map((l) => l.awake!), "midnight");
  const bed = middleTime(nights.map((l) => l.asleep!), "noon");
  const earlier: Change = {
    kind: "earlier",
    name: "Go to bed 30 minutes earlier",
    why: "You average under 7 hours.",
    time: toClock(toMin(bed) - 30),
  };
  const sameWake: Change = {
    kind: "same_wake",
    name: "Get up at the same time",
    why: "Your wake-up times move around. Weekends count too.",
    time: wake,
  };
  const outOfBed: Change = {
    kind: "out_of_bed",
    name: "If awake about 20 minutes, get up until sleepy",
    why: "You sleep long enough but don’t feel rested.",
    time: bed,
  };
  const out: Change[] = [];
  if (!met("enough")) out.push(earlier);
  if (!met("regular")) out.push(sameWake);
  if (!met("rested") && met("enough")) out.push(outOfBed);
  return out;
}

export const foodChanges = (a: FoodAnswers): Change[] =>
  habitsToWorkOn(a).map((h) => ({ kind: h.key, name: h.change, why: h.name, time: null }));

export const changeName = (area: HealthKey, kind: string): string =>
  area === "nutrition"
    ? HABITS.find((h) => h.key === kind)?.change ?? "Your change"
    : { earlier: "Go to bed 30 minutes earlier", same_wake: "Get up at the same time", out_of_bed: "If awake about 20 minutes, get up until sleepy" }[
        kind
      ] ?? "Your change";

/** Before and during a change, or null when either side has too little logged. */
export function sleepBeforeAfter(logs: HealthLog[], c: Pick<OpenChange, "start_day" | "end_day">) {
  const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDaysTo(from, i));
  const before = sleepStatus(logs, span(addDaysTo(c.start_day, -CHANGE_DAYS + 1), CHANGE_DAYS));
  // The first night affected is the one you wake from the day after it starts.
  const after = sleepStatus(logs, span(addDaysTo(c.start_day, 1), CHANGE_DAYS));
  return before && after && before.nights >= MIN_NIGHTS && after.nights >= MIN_NIGHTS ? { before, after } : null;
}

/** Grams of protein a day for someone training for strength. */
export const PROTEIN_PER_KG = 1.6;
