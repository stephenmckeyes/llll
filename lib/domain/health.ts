// ---------------------------------------------------------------------------
// Sleep and nutrition on /levels: a plain status over the last 7 days, never a
// level (docs/LEVELS.md). Days with nothing logged are left out, not failed.
// ---------------------------------------------------------------------------

export type HealthKey = "sleep" | "nutrition";
export type HealthLog = {
  /** YYYY-MM-DD; a night belongs to the day you wake up. */
  day: string;
  asleep: string | null;
  awake: string | null;
  servings: number | null;
};

export const HEALTH: Array<{ key: HealthKey; name: string; emoji: string }> = [
  { key: "sleep", name: "Sleep", emoji: "😴" },
  { key: "nutrition", name: "Nutrition", emoji: "🥦" },
];
export const healthFor = (key: string) => HEALTH.find((h) => h.key === key) ?? null;

export const SLEEP_GOAL_MIN = 7 * 60;
export const SERVINGS_GOAL = 5;

export const isClock = (v: unknown): v is string =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function minutesAsleep(l: Pick<HealthLog, "asleep" | "awake">): number | null {
  if (!l.asleep || !l.awake || l.asleep === l.awake) return null;
  return (toMin(l.awake) - toMin(l.asleep) + 1440) % 1440;
}

export const formatSleep = (min: number) =>
  min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;

/** The most nights whose bedtimes fit in one hour, across midnight too. */
export function regularNights(bedtimes: string[]): number {
  const m = bedtimes.map(toMin);
  return Math.max(0, ...m.map((start) => m.filter((x) => (x - start + 1440) % 1440 <= 60).length));
}

/** The 7 days ending today, oldest first. */
export function lastWeek(today: string): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => new Date(end - (6 - i) * 86400000).toISOString().slice(0, 10));
}

export type HealthStatus = {
  /** One per day, oldest first: met the mark, didn't, or nothing logged. */
  days: Array<{ day: string; met: boolean | null }>;
  headline: string;
  details: string[];
  next: string | null;
};

const outOf = (n: number, unit: string) => (n === 7 ? `7 ${unit}s` : `${n} ${unit}${n === 1 ? "" : "s"} logged`);

export function healthStatus(key: HealthKey, logs: HealthLog[], today: string): HealthStatus | null {
  const byDay = new Map(logs.map((l) => [l.day, l]));
  const week = lastWeek(today).map((day) => {
    const l = byDay.get(day);
    return { day, asleep: l?.asleep ?? null, value: !l ? null : key === "sleep" ? minutesAsleep(l) : l.servings };
  });
  const goal = key === "sleep" ? SLEEP_GOAL_MIN : SERVINGS_GOAL;
  const days = week.map(({ day, value }) => ({ day, met: value === null ? null : value >= goal }));
  const values = week.flatMap((w) => (w.value === null ? [] : [w.value]));
  if (values.length === 0) return null;
  const met = values.filter((v) => v >= goal).length;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;

  if (key === "nutrition") {
    const mean = Math.round(avg * 10) / 10;
    return {
      days,
      headline: `${SERVINGS_GOAL}+ servings on ${met} of ${outOf(values.length, "day")}`,
      details: [`Average ${mean} a day`],
      next: mean >= SERVINGS_GOAL ? null : `${Math.min(SERVINGS_GOAL, Math.floor(mean) + 1)} servings a day.`,
    };
  }
  const beds = week.flatMap((w) => (w.value !== null && w.asleep ? [w.asleep] : []));
  const regular = regularNights(beds);
  const mean = Math.round(avg / 5) * 5;
  return {
    days,
    headline: `7+ hours on ${met} of ${outOf(values.length, "night")}`,
    details: [
      `Average ${formatSleep(mean)}`,
      ...(beds.length > 1 ? [`Asleep within the same hour on ${regular} of ${beds.length}`] : []),
    ],
    next:
      avg < SLEEP_GOAL_MIN
        ? "Fall asleep a little earlier until you average 7 hours."
        : beds.length >= 4 && regular < beds.length - 2
          ? "Fall asleep within the same hour most nights."
          : null,
  };
}
