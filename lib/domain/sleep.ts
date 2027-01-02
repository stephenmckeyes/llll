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
  /** Only known from the calendar: on time or not, without the times. Null = not marked. */
  tapped?: { bed: boolean | null; up: boolean | null };
  /** Filled in on the calendar, so that's where it's taken out. */
  calendar?: true;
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
  /** `half` = one of the two was on time. */
  days: Array<{ day: string; met: boolean | null; half?: true }>;
  /** Where you stand and why, plainly. */
  facts: SleepFact[];
};

export function sleepStatus(logs: SleepLog[], target: SleepTarget | null, today: string): SleepStatus | null {
  const days = lastDays(today, WINDOW_DAYS);
  const byDay = new Map(logs.map((l) => [l.day, l]));
  const nights = days.flatMap((d) => {
    const l = byDay.get(d);
    const min = l ? minutesAsleep(l) : null;
    if (!l || (min === null && !l.tapped)) return [];
    const bed = l.bed ?? l.asleep;
    return [
      {
        day: d,
        min,
        bed,
        fall: l.fall_asleep_min,
        bedOk: !target ? null : bed ? clockGap(bed, target.bed) <= ON_TIME_MIN : (l.tapped?.bed ?? null),
        upOk: !target ? null : l.awake ? clockGap(l.awake, target.wake) <= ON_TIME_MIN : (l.tapped?.up ?? null),
      },
    ];
  });
  if (nights.length === 0) return null;
  const facts: SleepFact[] = [];
  const count = (key: string, said: string, one: string, list: Array<boolean | null>) => {
    const known = list.filter((x) => x !== null);
    const ok = known.filter(Boolean).length;
    if (known.length) facts.push({ key, text: `${said} ${ok} of ${known.length} ${one}${known.length === 1 ? "" : "s"}`, ok: ok >= known.length * 0.8 });
  };
  count("bed", "In bed on time", "night", nights.map((x) => x.bedOk));
  count("up", "Up on time", "morning", nights.map((x) => x.upOk));
  const timed = nights.flatMap((x) => (x.min === null || x.bed === null ? [] : [{ day: x.day, min: x.min, bed: x.bed }]));
  if (timed.length) {
    const average = Math.round(mean(timed.map((x) => x.min)) / 5) * 5;
    facts.push({
      key: "enough",
      text: `${formatSleep(average)} asleep a night${average < SLEEP_GOAL_MIN ? "; adults need 7 or more" : ""}`,
      ok: average >= SLEEP_GOAL_MIN,
    });
  }
  // Friday and Saturday nights, i.e. waking up on Saturday or Sunday.
  const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  const off = timed.filter((x) => weekend(x.day)).map((x) => x.bed);
  const on = timed.filter((x) => !weekend(x.day)).map((x) => x.bed);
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
  // In bed on time and not up yet isn't a yes or a no.
  const met = (x: (typeof nights)[number]) =>
    !target ? x.min !== null && x.min >= SLEEP_GOAL_MIN : x.bedOk && x.upOk ? true : x.bedOk === false || x.upOk === false ? false : null;
  const judged = nights.filter((x) => met(x) !== null);
  return {
    nights: judged.length,
    onTarget: target ? judged.filter(met).length : null,
    days: days.map((day) => {
      const x = nights.find((y) => y.day === day);
      return { day, met: x ? met(x) : null, ...(x && !met(x) && (x.bedOk || x.upOk) ? { half: true as const } : {}) };
    }),
    facts,
  };
}

/** Kinds of calendar activity that fill in a night (lib/domain/health-taps.ts). */
export const NIGHT = "night";
export const LOG_SLEEP = "log_sleep";
/** In bed, and up. Their names are from before they counted for anything. */
export const PAIR = ["phone", "same_wake"];

/** What can go on the calendar, timed from the target. First the three ways to keep track, from the
 *  least to do to the most; then the ones that only remind. */
export function sleepActivities(target: SleepTarget): HealthActivity[] {
  const before = (min: number) => toClock(toMin(target.bed) - min);
  return [
    { kind: NIGHT, name: "Slept on time", why: "One tap each morning. Done means in bed and up on time.", time: target.wake, fills: true },
    {
      kind: PAIR[0],
      name: "In bed on time",
      title: "In bed on time, and up on time",
      why: "One tap at night and one in the morning. Each counts by itself.",
      time: target.bed,
      fills: true,
      and: [{ kind: PAIR[1], name: "Up on time", time: target.wake }],
    },
    {
      kind: LOG_SLEEP,
      name: "Log my sleep",
      why: "Each morning it asks when you went to bed and got up. Shows how long you sleep too.",
      time: target.wake,
      fills: true,
      form: {
        fields: [
          { id: "bed", type: "time", label: "Went to bed", required: true },
          { id: "up", type: "time", label: "Got up", required: true },
          { id: "fall", type: "single_select", label: "Minutes to fall asleep", required: false, options: FALL_ASLEEP.map((x) => x.label) },
        ],
      },
    },
    { kind: "lights", name: "Dim the lights", time: before(60) },
    { kind: "wind_down", name: "Wind down, screens away", time: before(30) },
  ];
}
