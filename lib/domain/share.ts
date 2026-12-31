// What a link you send says (0135): the words on its page and in its picture, the message that
// goes with it, and the file that puts it on someone's own calendar. The database decides what
// may be shown (get_share_link); nothing here adds to it.

import { z } from "zod";

import type { DistUnit } from "@/lib/domain/cardio";
import { escapeText, fold, localDateTimeToUtcStamp } from "@/lib/domain/ics";
import { goalOfAdventure, isEndurance, saySize, type MissionKind, MISSION_KINDS } from "@/lib/domain/mission";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { generateInstances } from "@/lib/domain/rhythms";
import { formatTimeRange, type TimeFormat } from "@/lib/ui/format-time";
import { rhythmSchema, type Rhythm } from "@/lib/validators/rhythm";

export const SHARE_KINDS = ["friend", "mission", "activity", "invitation", "adventure"] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

const CODE = /^[a-z0-9]{12}$/;
export const isShareCode = (v: unknown): v is string => typeof v === "string" && CODE.test(v);
// No 0, 1, l or o, so it can be read off a picture.
const LETTERS = "23456789abcdefghijkmnpqrstuvwxyz";
export const shareCode = (random: Uint8Array): string => Array.from(random.slice(0, 12), (b) => LETTERS[b % 32]).join("");

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}/).transform((s) => s.slice(0, 10));
const shareSchema = z.object({
  kind: z.enum(SHARE_KINDS),
  from: z.object({ name: z.string(), timezone: z.string() }),
  mine: z.boolean(),
  friends: z.boolean(),
  it: z.object({
    name: z.string().optional(),
    date: day.nullish(),
    end_date: day.nullish(),
    kind: z.enum(MISSION_KINDS).nullish().catch(null),
    size: z.object({ distanceM: z.number(), climbM: z.number() }).nullish().catch(null),
    unit: z.enum(["km", "mi"]).nullish().catch(null),
    week: z.array(z.object({ name: z.string(), rhythm: rhythmSchema })).catch([]).default([]),
    rhythm: rhythmSchema.nullish().catch(null),
    times: z.array(z.string()).nullish(),
    end_times: z.array(z.string()).nullish(),
    notes: z.string().nullish(),
    place: z.string().nullish(),
    place_kind: z.enum(["public", "online", "private"]).nullish(),
    lat: z.number().nullish(),
    lng: z.number().nullish(),
    timezone: z.string().nullish(),
  }),
  adventure: z
    .object({
      name: z.string(),
      place: z.string(),
      category: z.string(),
      distance_km: z.coerce.number().nullable(),
      climb_m: z.number().nullable(),
      minutes: z.number().nullable(),
      about: z.string().nullish(),
    })
    .nullish(),
});
export type Share = z.infer<typeof shareSchema>;
export const parseShare = (raw: unknown): Share | null => {
  const r = shareSchema.safeParse(raw);
  return r.success ? r.data : null;
};

// ---- Words -------------------------------------------------------------------

const sayDay = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/** "9.5 mi with 3,500 ft of climb", from the mission or the adventure. */
export function shareSize(s: Share, unit: DistUnit): string | null {
  const a = s.adventure;
  const goal = a
    ? goalOfAdventure({ category: a.category, distanceKm: a.distance_km, elevationGainM: a.climb_m, estDurationMinutes: null })
    : { kind: s.it.kind ?? ("other" as MissionKind), size: s.it.size ?? null };
  return goal.size && isEndurance(goal.kind) ? saySize(goal.kind, goal.size, unit) : null;
}

/** When it is, in one line. */
export function shareWhen(s: Share, format: TimeFormat = "12h"): string | null {
  const { rhythm, date, end_date, times, end_times } = s.it;
  if (!date) return null;
  const at = (times ?? []).map((t, i) => formatTimeRange(t, end_times?.[i] ?? "", format)).join(", ");
  if (!rhythm || rhythm.type === "single") {
    const days = end_date && end_date > date ? `${sayDay(date)} to ${sayDay(end_date)}` : sayDay(date);
    return at ? `${days}, ${at}` : days;
  }
  const often = summarizeRhythm(rhythm);
  return at ? `${often}, ${at}` : often;
}

/** The line above the name on the page and in the picture. */
export function shareLead(s: Share): string {
  const who = s.from.name;
  switch (s.kind) {
    case "friend":
      return `${who} wants you along`;
    case "mission":
      // Their own words are often something to do ("Run a half marathon"), not a place.
      return s.adventure ? `${who} is getting ready for` : `${who}’s mission`;
    case "activity":
      return s.it.rhythm?.type === "single" ? `${who} is planning` : `${who} is doing`;
    case "invitation":
      return `${who} invited you to`;
    case "adventure":
      return `${who} has their eye on`;
  }
}
export const shareTitle = (s: Share): string => (s.kind === "friend" ? "Mission" : (s.it.name ?? "Mission"));

/** What goes in the text message, from the one sending it. */
export function shareMessage(s: Share): string {
  const name = shareTitle(s);
  switch (s.kind) {
    case "friend":
      return "I plan my weeks and adventures with Mission. Come join me:";
    case "mission":
      return s.adventure
        ? `I'm getting ready for ${name}${s.it.date ? ` on ${sayDay(s.it.date)}` : ""}. Want to do it with me?`
        : `My mission: ${name}${s.it.date ? `, ${sayDay(s.it.date)}` : ""}. Want to do it with me?`;
    case "activity":
      return `${name}, ${(shareWhen(s) ?? "").replace(/^Every/, "every")}. Want to do it with me?`;
    case "invitation":
      return `${name}, ${shareWhen(s) ?? "soon"}. Want to come?`;
    case "adventure":
      return `${name} looks good. Want to do it with me?`;
  }
}

// ---- Where saying yes takes you ------------------------------------------------

export type Accepted = { kind: ShareKind; ref_id: string | null; from_id: string; goal: string | null; adventure_id: string | null };
export function afterYes(a: Accepted, date: string | null, isNew: boolean): string {
  if (a.kind === "invitation") return `/friends/invitations?open=${a.ref_id}`;
  if (a.kind === "activity") return `/friends/${a.from_id}`;
  if (a.kind === "friend") return isNew ? "/mission/new" : `/friends/${a.from_id}`;
  const q = new URLSearchParams();
  if (a.adventure_id) q.set("adventure", a.adventure_id);
  else if (a.goal) q.set("goal", a.goal);
  if (date) q.set("date", date);
  return `/mission/new?${q}`;
}

// ---- On their own calendar -----------------------------------------------------

const BY = { mon: "MO", tue: "TU", wed: "WE", thu: "TH", fri: "FR", sat: "SA", sun: "SU" } as const;
const compact = (ymd: string) => ymd.replace(/-/g, "");
const plus = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** How it repeats, the way calendars write it. "3 times a week" has no days, so it can't be. */
function repeats(r: Rhythm): string | null {
  if (r.type === "daily") return "FREQ=DAILY";
  if (r.type === "weekdays") return `FREQ=WEEKLY;BYDAY=${r.days.map((d) => BY[d]).join(",")}`;
  if (r.type === "interval") return `FREQ=DAILY;INTERVAL=${r.days}`;
  return null;
}

type Entry = { date: string; lastDay: string; start: string | null; end: string | null; rule: string | null; utc: string | null };

/** What goes on the calendar. Empty when there's no day to put it on. */
export function shareEntries(s: Share, today: string): Entry[] {
  const { date, end_date, rhythm: said, times, end_times, timezone, place_kind } = s.it;
  const rhythm: Rhythm = said ?? { type: "single" };
  if (!date || rhythm.type === "frequency" || (s.kind === "activity" && rhythm.type === "single" && date < today)) return [];
  // Online, everyone is at it at the same moment; anywhere else it's the clock on the wall there.
  const utc = place_kind === "online" ? (timezone ?? s.from.timezone) : null;
  const slots = (times ?? []).filter((t) => /^\d{2}:\d{2}$/.test(t)).map((t, i) => ({ start: t, end: end_times?.[i] || null }));
  const at = slots.length ? slots : [{ start: null, end: null }];
  if (rhythm.type === "single") {
    const lastDay = end_date && end_date > date ? end_date : date;
    if (lastDay < today) return [];
    // Several days in a row are one long entry, without a clock time.
    return lastDay > date ? [{ date, lastDay, start: null, end: null, rule: null, utc }] : at.map((t) => ({ date, lastDay: date, ...t, rule: null, utc }));
  }
  const from = date > today ? date : today;
  const until = plus(from, 365);
  const days = generateInstances(rhythm, { from, to: end_date && end_date < until ? end_date : until }, { anchor: date }).map((x) => x.scheduledFor);
  if (days.length === 0) return [];
  const rule = repeats(rhythm);
  if (rule && !utc)
    return at.map((t) => ({ date: days[0], lastDay: days[0], ...t, rule: end_date ? `${rule};UNTIL=${compact(end_date)}${t.start ? "T235959" : ""}` : rule, utc }));
  // Written out one by one, so a clock change on one side doesn't move it on the other.
  return days.slice(0, 60).flatMap((d) => at.map((t) => ({ date: d, lastDay: d, ...t, rule: null, utc })));
}

const later = (hhmm: string, minutes: number): string => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
function span(e: Entry): { from: string; to: string; allDay: boolean } {
  if (!e.start) return { from: compact(e.date), to: compact(plus(e.lastDay, 1)), allDay: true };
  const end = e.end ?? later(e.start, 60);
  const endDay = end <= e.start ? plus(e.date, 1) : e.date;
  const stamp = (d: string, t: string) => (e.utc ? localDateTimeToUtcStamp(d, t, e.utc) : `${compact(d)}T${t.replace(":", "")}00`);
  return { from: stamp(e.date, e.start), to: stamp(endDay, end), allDay: false };
}

/** The .ics file every calendar app opens. */
export function shareFile(s: Share, entries: Entry[], code: string, url: string, now: Date): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mission//Shared//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  entries.forEach((e, i) => {
    const { from, to, allDay } = span(e);
    lines.push("BEGIN:VEVENT", `UID:${code}-${i}@mission`, `DTSTAMP:${stamp}`);
    lines.push(allDay ? `DTSTART;VALUE=DATE:${from}` : `DTSTART:${from}`, allDay ? `DTEND;VALUE=DATE:${to}` : `DTEND:${to}`);
    if (e.rule) lines.push(`RRULE:${e.rule}`);
    lines.push(fold(`SUMMARY:${escapeText(shareTitle(s))}`));
    if (s.it.place) lines.push(fold(`LOCATION:${escapeText(s.it.place)}`));
    lines.push(fold(`DESCRIPTION:${escapeText([s.it.notes, url].filter(Boolean).join("\n\n"))}`), "END:VEVENT");
  });
  return [...lines, "END:VCALENDAR", ""].join("\r\n");
}

/** Google Calendar's own "add this" page, for the first entry. */
export function shareGoogle(s: Share, entries: Entry[], url: string): string | null {
  const e = entries[0];
  if (!e || (entries.length > 1 && !e.rule)) return null;
  const { from, to } = span(e);
  const q = new URLSearchParams({ action: "TEMPLATE", text: shareTitle(s), dates: `${from}/${to}`, details: [s.it.notes, url].filter(Boolean).join("\n\n") });
  if (s.it.place) q.set("location", s.it.place);
  if (e.rule) q.set("recur", `RRULE:${e.rule}`);
  return `https://calendar.google.com/calendar/render?${q}`;
}
