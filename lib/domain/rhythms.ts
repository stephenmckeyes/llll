// ---------------------------------------------------------------------------
// Rhythm-to-instance generator
//
// PURE FUNCTION. The single most architecturally-load-bearing piece of v1:
//   - No database access
//   - No `new Date()` or current-time reads
//   - All inputs explicit; same inputs → same outputs
//
// Output is an array of "instances that should exist for this activity in
// this date range." The caller is responsible for upserting against the DB
// (the (activity_id, scheduled_for) unique index makes this safe).
// ---------------------------------------------------------------------------

import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  getDay,
  isAfter,
  isBefore,
  parseISO,
} from "date-fns";

import {
  normalizeFrequencyPeriod,
  type DayOfWeek,
  type PeriodUnit,
  type Rhythm,
} from "@/lib/validators/rhythm";

/** Calendar date as 'YYYY-MM-DD' — no time, no timezone. */
export type DateString = string;

export type Instance = { scheduledFor: DateString };

const dayNameToIndex: Record<DayOfWeek, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const toDate = (s: DateString): Date => parseISO(s);
const toString = (d: Date): DateString => format(d, "yyyy-MM-dd");

/**
 * Generate every instance that should exist for `rhythm` within `range`.
 *
 * @param rhythm  the recurrence rule (validated by rhythmSchema before call)
 * @param range   inclusive date window: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }
 * @param context optional:
 *                  - anchor: a date the rhythm falls on, for "every N days"
 *                    and "N times per period". Without it they count from
 *                    range.from, so pass it whenever range.from is just
 *                    "today" or "the day after the last one".
 */
export function generateInstances(
  rhythm: Rhythm,
  range: { from: DateString; to: DateString },
  context: { anchor?: DateString } = {}
): Instance[] {
  const from = toDate(range.from);
  const to = toDate(range.to);
  if (isAfter(from, to)) return [];

  switch (rhythm.type) {
    case "single":
      // Exactly one instance, on range.from (= the activity's start_date
      // when called from createActivity).
      return [{ scheduledFor: range.from }];

    case "daily":
      return generateDaily(from, to);

    case "weekdays":
      return generateWeekdays(rhythm.days, from, to);

    case "interval":
      return generateInterval(
        rhythm.days,
        from,
        to,
        context.anchor ? toDate(context.anchor) : from
      );

    case "cycle": {
      const start = context.anchor ? toDate(context.anchor) : from;
      const on = new Set(rhythm.on);
      return eachDayOfInterval({ start: from, end: to })
        .filter((d) => {
          const n = differenceInCalendarDays(d, start) % rhythm.length;
          return on.has(n < 0 ? n + rhythm.length : n);
        })
        .map((d) => ({ scheduledFor: toString(d) }));
    }

    case "frequency": {
      // `count` is metadata for the UI ("Goal X/N"); generator emits one
      // instance per period of length (perCount * perUnit). Old data may
      // still have `period` (single unit, count=1), so normalize.
      const { perCount, perUnit } = normalizeFrequencyPeriod(rhythm);
      return generateFrequency(perCount, perUnit, from, to, context.anchor ? toDate(context.anchor) : from);
    }

    default: {
      const _never: never = rhythm;
      throw new Error(`Unhandled rhythm type: ${JSON.stringify(_never)}`);
    }
  }
}

// ---------------------------------------------------------------------------

function generateDaily(from: Date, to: Date): Instance[] {
  return eachDayOfInterval({ start: from, end: to }).map((d) => ({
    scheduledFor: toString(d),
  }));
}

function generateWeekdays(
  days: DayOfWeek[],
  from: Date,
  to: Date
): Instance[] {
  const targetDows = new Set(days.map((d) => dayNameToIndex[d]));
  return eachDayOfInterval({ start: from, end: to })
    .filter((d) => targetDows.has(getDay(d)))
    .map((d) => ({ scheduledFor: toString(d) }));
}

function generateInterval(
  intervalDays: number,
  from: Date,
  to: Date,
  anchor: Date
): Instance[] {
  const out: Instance[] = [];
  let cursor = anchor;
  while (isBefore(cursor, from)) {
    cursor = addDays(cursor, intervalDays);
  }
  while (!isAfter(cursor, to)) {
    out.push({ scheduledFor: toString(cursor) });
    cursor = addDays(cursor, intervalDays);
  }
  return out;
}

function generateFrequency(
  perCount: number,
  perUnit: PeriodUnit,
  from: Date,
  to: Date,
  anchor: Date
): Instance[] {
  // Anchor periods to the activity's start_date — not to
  // Mon-of-week or 1st-of-month. So if the user starts a "3× per week"
  // activity on a Wednesday, the periods are Wed → Tue, not Mon → Sun.
  const out: Instance[] = [];
  let cursor = anchor;
  while (isBefore(cursor, from)) cursor = advancePeriod(cursor, perCount, perUnit);
  while (!isAfter(cursor, to)) {
    out.push({ scheduledFor: toString(cursor) });
    cursor = advancePeriod(cursor, perCount, perUnit);
  }
  return out;
}

function advancePeriod(d: Date, count: number, unit: PeriodUnit): Date {
  switch (unit) {
    case "days":
      return addDays(d, count);
    case "weeks":
      return addWeeks(d, count);
    case "months":
      return addMonths(d, count);
  }
}
