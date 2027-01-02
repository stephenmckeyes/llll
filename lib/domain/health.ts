// Shared by the Sleep and Nutrition pages under /levels: names, days and clock
// times. Sleep rules: sleep.ts. Food plan rules: nutrition.ts.

import type { FormSchema } from "./entries";

export type HealthKey = "sleep" | "nutrition";

export const HEALTH: Array<{ key: HealthKey; name: string; emoji: string }> = [
  { key: "sleep", name: "Sleep", emoji: "😴" },
  { key: "nutrition", name: "Nutrition", emoji: "🥦" },
];
export const healthFor = (key: string) => HEALTH.find((h) => h.key === key) ?? null;

/** How far back both pages look. */
export const WINDOW_DAYS = 14;

export const isClock = (v: unknown): v is string =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export const toClock = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
/** Minutes from a to b going forward, 0–1439. */
export const minutesBetween = (a: string, b: string) => (toMin(b) - toMin(a) + 1440) % 1440;
/** Minutes apart either way round the clock, 0–720. */
export const clockGap = (a: string, b: string) => Math.min(minutesBetween(a, b), minutesBetween(b, a));

export const addDaysTo = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** The n days ending today, oldest first. */
export const lastDays = (today: string, n: number): string[] =>
  Array.from({ length: n }, (_, i) => addDaysTo(today, i - n + 1));

/** Something that can go on the calendar from a health page. */
export type HealthActivity = {
  kind: string;
  name: string;
  /** On the page, when that should say more than its name on the calendar. */
  title?: string;
  /** Shown under the name. */
  why?: string;
  time: string | null;
  /** Several a day: each is ticked off by itself. */
  times?: string[];
  weekly?: true;
  /** What's marked on the calendar counts on the page. One of these at a time. */
  fills?: true;
  /** What it asks when it's done. */
  form?: FormSchema;
  notes?: string;
  /** Goes on and off the calendar together with it. */
  and?: HealthActivity[];
};
export const withPairs = (items: HealthActivity[]): HealthActivity[] => items.flatMap((a) => [a, ...(a.and ?? [])]);
export type LinkedActivity = { id: string; area: HealthKey; kind: string };
