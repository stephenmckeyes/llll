// ---------------------------------------------------------------------------
// Sleep: a set bedtime and wake time, a check-in each morning, and "nights on
// target" out of the last 14 (docs/LEVELS.md). Never a level: more sleep isn't
// endlessly better. Nights with nothing logged are left out, not failed.
// ---------------------------------------------------------------------------

import { WINDOW_DAYS, clockGap, lastDays, minutesBetween, toClock, toMin, type HealthActivity } from "./health";

export type SleepLog = {
  /** YYYY-MM-DD; a night belongs to the day you wake up. */
  day: string;
  /** Lights out. Null on nights logged before bedtimes were asked for. */
  bed: string | null;
  asleep: string | null;
  awake: string | null;
  fall_asleep_min: number | null;
};
export type SleepTarget = { bed: string; wake: string };

/** On time = within this many minutes of the target. */
export const ON_TIME_MIN = 30;
export const SLEEP_GOAL_MIN = 7 * 60;

/** Rough answers are all anyone can give; the number is what's stored. */
export const FALL_ASLEEP: Array<{ min: number; label: string }> = [
  { min: 5, label: "Under 10" },
  { min: 15, label: "10–20" },
  { min: 30, label: "20–45" },
  { min: 60, label: "45+" },
];
const nearest = (min: number) =>
  FALL_ASLEEP.reduce((best, x) => (Math.abs(x.min - min) < Math.abs(best.min - min) ? x : best));

export function minutesAsleep(l: Pick<SleepLog, "asleep" | "awake">): number | null {
  if (!l.asleep || !l.awake || l.asleep === l.awake) return null;
  return minutesBetween(l.asleep, l.awake);
}

export const formatSleep = (min: number) =>
  min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
/** Average clock time, counted from noon so 23:30 and 00:30 are neighbors. */
const meanBed = (times: string[]) => mean(times.map((t) => (toMin(t) + 720) % 1440));

export type SleepFact = { key: string; text: string; ok: boolean };
export type SleepStatus = {
  nights: number;
  /** Null without a target. */
  onTarget: number | null;
  days: Array<{ day: string; met: boolean | null }>;
  /** Where you stand and why, plainly. */
  facts: SleepFact[];
};

export function sleepStatus(logs: SleepLog[], target: SleepTarget | null, today: string): SleepStatus | null {
  const days = lastDays(today, WINDOW_DAYS);
  const byDay = new Map(logs.map((l) => [l.day, l]));
  const nights = days.flatMap((d) => {
    const l = byDay.get(d);
    const min = l ? minutesAsleep(l) : null;
    if (!l || min === null) return [];
    const bed = l.bed ?? l.asleep!;
    return [
      {
        day: d,
        min,
        bed,
        fall: l.fall_asleep_min,
        bedOk: target ? clockGap(bed, target.bed) <= ON_TIME_MIN : null,
        upOk: target ? clockGap(l.awake!, target.wake) <= ON_TIME_MIN : null,
      },
    ];
  });
  if (nights.length === 0) return null;
  const n = nights.length;
  const facts: SleepFact[] = [];
  if (target) {
    const bed = nights.filter((x) => x.bedOk).length;
    const up = nights.filter((x) => x.upOk).length;
    facts.push({ key: "bed", text: `In bed on time ${bed} of ${n} night${n === 1 ? "" : "s"}`, ok: bed >= n * 0.8 });
    facts.push({ key: "up", text: `Up on time ${up} of ${n} morning${n === 1 ? "" : "s"}`, ok: up >= n * 0.8 });
  }
  const average = Math.round(mean(nights.map((x) => x.min)) / 5) * 5;
  facts.push({
    key: "enough",
    text: `${formatSleep(average)} asleep a night${average < SLEEP_GOAL_MIN ? "; adults need 7 or more" : ""}`,
    ok: average >= SLEEP_GOAL_MIN,
  });
  // Friday and Saturday nights, i.e. waking up on Saturday or Sunday.
  const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  const off = nights.filter((x) => weekend(x.day)).map((x) => x.bed);
  const on = nights.filter((x) => !weekend(x.day)).map((x) => x.bed);
  if (off.length >= 2 && on.length >= 3) {
    const later = Math.round((meanBed(off) - meanBed(on)) / 5) * 5;
    if (later >= 45) facts.push({ key: "weekend", text: `Bed ${formatSleep(later)} later on weekends`, ok: false });
  }
  const falls = nights.flatMap((x) => (x.fall === null ? [] : [x.fall]));
  if (falls.length >= 3) {
    const usual = nearest(median(falls));
    facts.push({
      key: "fall",
      text:
        usual.min < 10
          ? "Asleep in under 10 minutes most nights, which can mean you're short on sleep"
          : `${usual.label} minutes to fall asleep${usual.min > 20 ? "; 10–20 is usual" : ""}`,
      ok: usual.min === 15,
    });
  }
  return {
    nights: n,
    onTarget: target ? nights.filter((x) => x.bedOk && x.upOk).length : null,
    days: days.map((day) => {
      const x = nights.find((y) => y.day === day);
      return { day, met: x ? (target ? !!(x.bedOk && x.upOk) : x.min >= SLEEP_GOAL_MIN) : null };
    }),
    facts,
  };
}

/** What can go on the calendar, timed from the target. */
export function sleepActivities(target: SleepTarget): HealthActivity[] {
  const before = (min: number) => toClock(toMin(target.bed) - min);
  return [
    { kind: "lights", name: "Dim the lights", time: before(60) },
    { kind: "wind_down", name: "Wind down, screens away", time: before(30) },
    { kind: "phone", name: "Lights out, phone away from the bed", time: target.bed },
    { kind: "same_wake", name: "Get up at the same time", time: target.wake },
  ];
}
