// ---------------------------------------------------------------------------
// Reading another calendar's .ics file into activities (pure). Only what's
// still to come is kept, on the person's own clock.
//
// Repeats that Mission has too (daily, certain weekdays, every N days or
// weeks) stay repeats. Anything else, like "the 2nd Tuesday" or a birthday,
// becomes one activity per date for the next year.
// ---------------------------------------------------------------------------

import { moveClock, isTimeZone } from "@/lib/domain/time-zones";
import type { DayOfWeek, Rhythm } from "@/lib/validators/rhythm";

export type ImportEvent = {
  /** Unique per person's calendar, so bringing it in twice adds nothing. */
  uid: string;
  name: string;
  notes: string | null;
  rhythm: Rhythm;
  start: string;
  /** Last day; null = repeats with no end. */
  end: string | null;
  time: string | null;
  endTime: string | null;
  /** Days a repeating one doesn't happen, or happens at another time. */
  skip: string[];
};

/** The most brought in at once. */
export const MAX_EVENTS = 300;
/** Biggest file read, in characters. */
export const MAX_FILE = 5_000_000;
const YEAR = 365;

const MS = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(ms(d) + n * MS);
const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / MS);

// ---- Lines ----------------------------------------------------------------

type Prop = { name: string; params: Record<string, string>; value: string };

function readLine(line: string): Prop | null {
  // The value starts at the first ":" outside quotes.
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 1) return null;
  const [name, ...rest] = line.slice(0, colon).match(/(?:[^;"]|"[^"]*")+/g) ?? [];
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const p of rest) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

const text = (v: string) =>
  v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c)).trim();

type Block = { props: Prop[]; one: (name: string) => Prop | undefined };

/** Every VEVENT and VTIMEZONE, without what's nested in them (alarms). */
function readBlocks(ics: string): { events: Block[]; zones: Map<string, string> } {
  const lines = ics.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: Block[] = [];
  const zones = new Map<string, string>();
  const inside: string[] = [];
  let props: Prop[] = [];
  let zoneId = "";
  for (const line of lines) {
    const p = readLine(line);
    if (!p) continue;
    if (p.name === "BEGIN") {
      inside.push(p.value.trim().toUpperCase());
      if (inside.at(-1) === "VEVENT") props = [];
      if (inside.at(-1) === "VTIMEZONE") zoneId = "";
    } else if (p.name === "END") {
      if (inside.pop() === "VEVENT") {
        const own = props;
        events.push({ props: own, one: (name) => own.find((x) => x.name === name) });
      }
    } else if (inside.at(-1) === "VEVENT") props.push(p);
    else if (inside.at(-1) === "VTIMEZONE" && p.name === "TZID") zoneId = p.value.trim();
    else if (inside.at(-1) === "STANDARD" && p.name === "TZOFFSETTO" && zoneId) zones.set(zoneId, p.value.trim());
  }
  return { events, zones };
}

// ---- Time zones -----------------------------------------------------------

/** Outlook's own names for the common ones. */
const WINDOWS_ZONES: Record<string, string> = {
  "Hawaiian Standard Time": "Pacific/Honolulu",
  "Alaskan Standard Time": "America/Anchorage",
  "Pacific Standard Time": "America/Los_Angeles",
  "US Mountain Standard Time": "America/Phoenix",
  "Mountain Standard Time": "America/Denver",
  "Central Standard Time": "America/Chicago",
  "Canada Central Standard Time": "America/Regina",
  "Central Standard Time (Mexico)": "America/Mexico_City",
  "Central America Standard Time": "America/Guatemala",
  "Eastern Standard Time": "America/New_York",
  "US Eastern Standard Time": "America/Indiana/Indianapolis",
  "SA Pacific Standard Time": "America/Bogota",
  "Atlantic Standard Time": "America/Halifax",
  "Newfoundland Standard Time": "America/St_Johns",
  "E. South America Standard Time": "America/Sao_Paulo",
  "Argentina Standard Time": "America/Argentina/Buenos_Aires",
  "Pacific SA Standard Time": "America/Santiago",
  UTC: "UTC",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "GMT Standard Time": "Europe/London",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "Romance Standard Time": "Europe/Paris",
  "GTB Standard Time": "Europe/Bucharest",
  "FLE Standard Time": "Europe/Kiev",
  "E. Europe Standard Time": "Europe/Chisinau",
  "Turkey Standard Time": "Europe/Istanbul",
  "Russian Standard Time": "Europe/Moscow",
  "Israel Standard Time": "Asia/Jerusalem",
  "Egypt Standard Time": "Africa/Cairo",
  "South Africa Standard Time": "Africa/Johannesburg",
  "E. Africa Standard Time": "Africa/Nairobi",
  "W. Central Africa Standard Time": "Africa/Lagos",
  "Arab Standard Time": "Asia/Riyadh",
  "Arabian Standard Time": "Asia/Dubai",
  "Pakistan Standard Time": "Asia/Karachi",
  "India Standard Time": "Asia/Kolkata",
  "Bangladesh Standard Time": "Asia/Dhaka",
  "SE Asia Standard Time": "Asia/Bangkok",
  "Singapore Standard Time": "Asia/Singapore",
  "China Standard Time": "Asia/Shanghai",
  "Taipei Standard Time": "Asia/Taipei",
  "Korea Standard Time": "Asia/Seoul",
  "Tokyo Standard Time": "Asia/Tokyo",
  "W. Australia Standard Time": "Australia/Perth",
  "Cen. Australia Standard Time": "Australia/Adelaide",
  "AUS Central Standard Time": "Australia/Darwin",
  "E. Australia Standard Time": "Australia/Brisbane",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "New Zealand Standard Time": "Pacific/Auckland",
};

/** A zone this computer knows, or null for "whatever the clock says here". */
function zoneFor(id: string | undefined, offsets: Map<string, string>): string | null {
  if (!id) return null;
  if (isTimeZone(id)) return id;
  if (WINDOWS_ZONES[id]) return WINDOWS_ZONES[id];
  // "/citadel.org/20210210_1/America/New_York"
  const parts = String(id).split("/");
  for (const n of [3, 2]) {
    const tail = parts.slice(-n).join("/");
    if (parts.length > n && isTimeZone(tail)) return tail;
  }
  // Made-up name: go by the winter offset the file gives it.
  const offset = offsets.get(id)?.match(/^([+-])(\d{2})(\d{2})/);
  if (offset) {
    const zone = `${offset[1]}${offset[2]}:${offset[3]}`;
    if (isTimeZone(zone)) return zone;
  }
  return null;
}

// ---- Dates ----------------------------------------------------------------

/** `zone`: null = no zone given, so the same clock time wherever you are. */
type When = { date: string; time: string | null; zone: string | null };

function readWhen(value: string, zone: string | null): When | null {
  const m = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (Number.isNaN(ms(date)) || iso(ms(date)) !== date) return null;
  return { date, time: m[4] ? `${m[4]}:${m[5]}` : null, zone: m[7] ? "UTC" : zone };
}

/** On the person's own clock. */
function here(w: When, zone: string): { date: string; time: string | null } {
  if (!w.time || !w.zone || w.zone === zone) return { date: w.date, time: w.time };
  return moveClock(w.date, w.time, w.zone, zone);
}

/** Minutes in "P1DT2H30M" or "P1W". */
function readDuration(value: string): number {
  const m = value.trim().match(/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/);
  if (!m) return 0;
  const [w, d, h, min] = m.slice(1).map((x) => Number(x ?? 0));
  return (w * 7 + d) * 1440 + h * 60 + min;
}

// ---- Repeats --------------------------------------------------------------

const ICS_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const DAYS: DayOfWeek[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** 0 = Monday. */
const weekday = (d: string) => (new Date(ms(d)).getUTCDay() + 6) % 7;

type Rule = {
  freq: string;
  interval: number;
  count: number | null;
  until: string | null;
  byDay: Array<{ day: number; nth: number }>;
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  /** Uses something not handled here. */
  odd: boolean;
};

function readRule(value: string): Rule {
  const p: Record<string, string | undefined> = Object.fromEntries(
    value.trim().toUpperCase().split(";").map((x) => x.split("="))
  );
  const nums = (v?: string) => (v ? v.split(",").map(Number).filter(Number.isInteger) : []);
  const until = p.UNTIL?.match(/^(\d{4})(\d{2})(\d{2})/);
  return {
    freq: p.FREQ ?? "",
    interval: Math.max(1, Number(p.INTERVAL) || 1),
    count: Number(p.COUNT) || null,
    until: until ? `${until[1]}-${until[2]}-${until[3]}` : null,
    byDay: (p.BYDAY ?? "").split(",").flatMap((x) => {
      const m = x.match(/^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/);
      return m ? [{ day: ICS_DAYS.indexOf(m[2]), nth: Number(m[1] ?? 0) }] : [];
    }),
    byMonthDay: nums(p.BYMONTHDAY),
    byMonth: nums(p.BYMONTH),
    bySetPos: nums(p.BYSETPOS),
    odd: Boolean(p.BYYEARDAY || p.BYWEEKNO || p.BYHOUR || p.BYMINUTE),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The days a monthly (or yearly) rule picks in one month. */
function daysInMonth(rule: Rule, year: number, month: number, startDay: number): string[] {
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const at = (d: number) => `${year}-${pad(month)}-${pad(d)}`;
  let days: number[];
  if (rule.byDay.length > 0) {
    days = [];
    for (let d = 1; d <= length; d++) {
      const w = weekday(at(d));
      const nth = Math.ceil(d / 7);
      const fromEnd = -Math.ceil((length - d + 1) / 7);
      if (rule.byDay.some((b) => b.day === w && (b.nth === 0 || b.nth === nth || b.nth === fromEnd))) days.push(d);
    }
  } else {
    const wanted = rule.byMonthDay.length > 0 ? rule.byMonthDay : [startDay];
    days = wanted.map((d) => (d < 0 ? length + 1 + d : d)).filter((d) => d >= 1 && d <= length);
    days.sort((a, b) => a - b);
  }
  if (rule.bySetPos.length > 0) {
    const all = days;
    days = rule.bySetPos.map((n) => all[n > 0 ? n - 1 : all.length + n]).filter((d) => d !== undefined);
  }
  return days.map(at);
}

/** Every date the rule falls on from its first day through `to`. */
function datesOf(rule: Rule, first: string, to: string): string[] {
  const last = rule.until && rule.until < to ? rule.until : to;
  const out: string[] = [];
  const full = () => rule.count !== null && out.length >= rule.count;
  const add = (d: string) => {
    if (d >= first && d <= last && !full()) out.push(d);
  };
  const [y, m, day] = first.split("-").map(Number);
  const inMonth = (d: string) => rule.byMonth.length === 0 || rule.byMonth.includes(Number(d.slice(5, 7)));
  if (rule.freq === "DAILY") {
    for (let d = first; d <= last && !full(); d = addDays(d, rule.interval)) {
      if (inMonth(d) && (rule.byDay.length === 0 || rule.byDay.some((b) => b.day === weekday(d)))) add(d);
    }
  } else if (rule.freq === "WEEKLY") {
    const days = (rule.byDay.length > 0 ? rule.byDay.map((b) => b.day) : [weekday(first)]).sort((a, b) => a - b);
    for (let w = addDays(first, -weekday(first)); w <= last && !full(); w = addDays(w, 7 * rule.interval)) {
      for (const d of days) if (inMonth(addDays(w, d))) add(addDays(w, d));
    }
  } else if (rule.freq === "MONTHLY") {
    for (let i = 0; !full(); i += rule.interval) {
      const at = new Date(Date.UTC(y, m - 1 + i, 1));
      if (iso(at.getTime()) > last) break;
      for (const d of daysInMonth(rule, at.getUTCFullYear(), at.getUTCMonth() + 1, day)) if (inMonth(d)) add(d);
    }
  } else if (rule.freq === "YEARLY") {
    const months = rule.byMonth.length > 0 ? [...rule.byMonth].sort((a, b) => a - b) : [m];
    for (let year = y; `${year}-01-01` <= last && !full(); year += rule.interval) {
      for (const month of months) for (const d of daysInMonth(rule, year, month, day)) add(d);
    }
  } else add(first);
  return out;
}

/** The same repeat in Mission, or null when it has no match. */
function rhythmFor(rule: Rule, first: string): Rhythm | null {
  if (rule.odd || rule.byMonth.length || rule.byMonthDay.length || rule.bySetPos.length) return null;
  const days = rule.byDay.map((b) => b.day);
  if (rule.freq === "DAILY") {
    if (days.length > 0) return rule.interval === 1 ? { type: "weekdays", days: names(days) } : null;
    return rule.interval === 1 ? { type: "daily" } : { type: "interval", days: rule.interval };
  }
  if (rule.freq === "WEEKLY") {
    const on = days.length > 0 ? days : [weekday(first)];
    if (rule.interval === 1) return { type: "weekdays", days: names(on) };
    return on.length === 1 ? { type: "interval", days: rule.interval * 7 } : null;
  }
  return null;
}
const names = (days: number[]) => [...new Set(days)].sort((a, b) => a - b).map((d) => DAYS[d]);

// ---- The whole file -------------------------------------------------------

export type CalendarRead = {
  events: ImportEvent[];
  /** Left out because there were too many; bring these in first, then again. */
  more: number;
  /** Already in Mission from an earlier time. */
  already: number;
};

/** Is this a calendar file at all? */
export const isCalendar = (text: string) => /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text);

export function readCalendar(
  ics: string,
  { timeZone, today, known = [] }: { timeZone: string; today: string; known?: Iterable<string> }
): CalendarRead {
  const { events: blocks, zones } = readBlocks(ics);
  const horizon = addDays(today, YEAR);
  const when = (p: Prop | undefined) => (p ? readWhen(p.value, zoneFor(p.params.TZID, zones)) : null);

  // A moved or renamed day of a repeating event comes as its own block.
  const changed = new Map<string, Set<string>>();
  for (const b of blocks) {
    const at = when(b.one("RECURRENCE-ID"));
    const uid = b.one("UID")?.value.trim().slice(-400);
    if (at && uid) changed.set(uid, (changed.get(uid) ?? new Set()).add(here(at, timeZone).date));
  }

  const out: ImportEvent[] = [];
  for (const b of blocks) {
    const from = when(b.one("DTSTART"));
    // Some are very long; their ends are what tell them apart.
    const uid = b.one("UID")?.value.trim().slice(-400);
    // Mission's own events, in a calendar that shows Mission.
    if (uid?.endsWith("@mission")) continue;
    if (!from || !uid || b.one("STATUS")?.value.trim().toUpperCase() === "CANCELLED") continue;

    // How long it is: whole days for all-day things, minutes otherwise.
    const to = when(b.one("DTEND"));
    const lasts = b.one("DURATION") ? readDuration(b.one("DURATION")!.value) : 0;
    const start = here(from, timeZone);
    let extraDays = 0;
    let endTime: string | null = null;
    if (!from.time) {
      extraDays = to ? daysBetween(from.date, to.date) - 1 : Math.ceil(lasts / 1440) - 1;
    } else {
      const minutesOf = (d: { date: string; time: string | null }) =>
        ms(d.date) / 60_000 + Number(d.time?.slice(0, 2) ?? 0) * 60 + Number(d.time?.slice(3, 5) ?? 0);
      const length = to ? minutesOf(here(to, timeZone)) - minutesOf(start) : lasts;
      if (length >= 1440) extraDays = Math.floor(length / 1440);
      else if (length > 0) {
        const end = (Number(start.time!.slice(0, 2)) * 60 + Number(start.time!.slice(3, 5)) + length) % 1440;
        endTime = `${pad(Math.floor(end / 60))}:${pad(end % 60)}`;
      }
    }
    extraDays = Math.max(0, extraDays);

    const base = {
      name: text(b.one("SUMMARY")?.value ?? "").slice(0, 120) || "Busy",
      notes: notesFor(b),
      time: start.time,
      endTime,
    };
    const once = (id: string, date: string): ImportEvent | null => {
      const end = addDays(date, extraDays);
      if (end < today || date > horizon) return null;
      return { ...base, uid: id, rhythm: { type: "single" }, start: date < today ? today : date, end, skip: [] };
    };

    const ruleText = b.one("RRULE")?.value;
    const replaces = when(b.one("RECURRENCE-ID"));
    if (!ruleText || replaces) {
      const one = once(replaces ? `${uid}#${here(replaces, timeZone).date}` : uid, start.date);
      if (one) out.push(one);
      continue;
    }

    const rule = readRule(ruleText);
    // Its days can fall on the day before or after on this person's clock.
    const shift = daysBetween(from.date, start.date);
    const skip = new Set(changed.get(uid) ?? []);
    for (const p of b.props) {
      if (p.name !== "EXDATE") continue;
      for (const v of p.value.split(",")) {
        const at = readWhen(v, zoneFor(p.params.TZID, zones));
        if (at) skip.add(here(at, timeZone).date);
      }
    }
    // A set number of times is followed to its end; the rest a year ahead.
    const ends = rule.count !== null || rule.until !== null;
    const dates = datesOf(rule, from.date, ends ? addDays(today, YEAR * 20) : horizon)
      .map((d) => addDays(d, shift))
      .filter((d) => d >= today && !skip.has(d));
    if (dates.length === 0) continue;

    const rhythm = rhythmFor(rule, from.date);
    if (!rhythm || dates.length === 1) {
      for (const d of dates) {
        const one = once(`${uid}#${d}`, d);
        if (one) out.push(one);
      }
      continue;
    }
    // Clock changes: go by the first day still to come.
    const local = here({ ...from, date: addDays(dates[0], -shift) }, timeZone);
    const moved = local.time && endTime && start.time ? shiftTime(endTime, start.time, local.time) : endTime;
    out.push({
      ...base,
      uid,
      time: local.time,
      endTime: moved,
      rhythm:
        rhythm.type === "weekdays" ? { ...rhythm, days: rhythm.days.map((d) => DAYS[(DAYS.indexOf(d) + shift + 7) % 7]) } : rhythm,
      start: dates[0],
      end: ends ? dates.at(-1)! : null,
      skip: [...skip].filter((d) => d > dates[0] && d <= horizon).sort(),
    });
  }

  // One entry per id (some files repeat them), repeats first, then by date.
  const byId = new Map(out.map((e) => [e.uid, e]));
  const all = byId.size;
  for (const uid of known) byId.delete(uid);
  const unique = [...byId.values()].sort(
    (a, b) =>
      Number(a.rhythm.type === "single") - Number(b.rhythm.type === "single") ||
      a.start.localeCompare(b.start) ||
      (a.time ?? "").localeCompare(b.time ?? "") ||
      a.name.localeCompare(b.name)
  );
  return {
    events: unique.slice(0, MAX_EVENTS),
    more: Math.max(0, unique.length - MAX_EVENTS),
    already: all - unique.length,
  };
}

/** Move an end time by as much as its start moved. */
function shiftTime(end: string, from: string, to: string): string {
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const m = (min(end) + min(to) - min(from) + 2880) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Where it is, and the link to join. */
function notesFor(b: Block): string | null {
  const place = text(b.one("LOCATION")?.value ?? "");
  const link = text(
    (b.one("X-GOOGLE-CONFERENCE") ?? b.one("X-MICROSOFT-SKYPETEAMSMEETINGURL") ?? b.one("URL"))?.value ?? ""
  );
  const parts = [place, /^https:\/\//.test(link) && !place.includes(link) ? link : ""].filter(Boolean);
  return parts.length > 0 ? parts.join("\n").slice(0, 500) : null;
}
