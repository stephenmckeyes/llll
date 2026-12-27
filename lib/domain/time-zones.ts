// ---------------------------------------------------------------------------
// Moving a schedule from one time zone to another (pure). Online invitations
// keep the host's clock times; each viewer sees, and gets on their calendar,
// the same moment in their own.
// ---------------------------------------------------------------------------

import type { DayOfWeek, Rhythm } from "@/lib/validators/rhythm";

const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string): Intl.DateTimeFormat {
  let f = formats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    formats.set(zone, f);
  }
  return f;
}
export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone) return false;
  try {
    format(zone);
    return true;
  } catch {
    return false;
  }
}

/** The zone's clock at a moment, as if that clock were UTC (ms). */
function clockAt(moment: number, zone: string): number {
  const p = Object.fromEntries(format(zone).formatToParts(moment).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const addDays = (d: string, n: number) => isoDay(dayMs(d) + n * DAY);

/** A date and "HH:MM" on one zone's clock → the same moment on another's. */
export function moveClock(date: string, time: string, from: string, to: string): { date: string; time: string } {
  const wall = Date.parse(`${date}T${time.slice(0, 5)}:00Z`);
  // Twice, so a moment next to a clock change lands on the right side of it.
  let moment = wall - (clockAt(wall, from) - wall);
  moment = wall - (clockAt(moment, from) - moment);
  const there = new Date(clockAt(moment, to)).toISOString();
  return { date: there.slice(0, 10), time: there.slice(11, 16) };
}

const WEEK: DayOfWeek[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export type Schedule = {
  rhythm: Rhythm;
  startDate: string;
  endDate: string | null;
  scheduledTimes: string[];
  scheduledEndTimes: string[];
};

/** A whole schedule in another zone. Dates and weekdays move with the first
 *  time of day (online invitations have only one). A repeating one uses the
 *  clocks as they are on `today` once it has started. */
export function moveSchedule<T extends Schedule>(s: T, from: string | null, to: string | null, today: string): T {
  if (!isTimeZone(from) || !isTimeZone(to) || from === to || !s.scheduledTimes[0]) return s;
  const day = s.rhythm.type !== "single" && s.startDate < today ? today : s.startDate;
  const move = (t: string) => moveClock(day, t, from, to);
  const shift = Math.round((dayMs(move(s.scheduledTimes[0]).date) - dayMs(day)) / DAY);
  return {
    ...s,
    rhythm:
      s.rhythm.type === "weekdays"
        ? { ...s.rhythm, days: s.rhythm.days.map((d) => WEEK[(WEEK.indexOf(d) + shift + 7) % 7]) }
        : s.rhythm,
    startDate: addDays(s.startDate, shift),
    endDate: s.endDate && addDays(s.endDate, shift),
    scheduledTimes: s.scheduledTimes.map((t) => move(t).time),
    scheduledEndTimes: s.scheduledEndTimes.map((t) => (t ? move(t).time : t)),
  };
}

/** "Alaska Time". */
export function zoneName(zone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts();
    return parts.find((p) => p.type === "timeZoneName")?.value ?? zone;
  } catch {
    return zone;
  }
}
