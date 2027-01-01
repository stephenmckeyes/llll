// ---------------------------------------------------------------------------
// What the add and edit forms send (activity-form-fields.tsx), checked and
// turned into an activities row. Adding, editing, one-day edits and drafts all
// read the form here, so none of them can drop a field the others save.
// ---------------------------------------------------------------------------

import { isEntryKind, parseEntrySchema } from "./entries";
import { remindersSchema, type Reminder } from "@/lib/validators/reminder";
import { rhythmSchema, type Rhythm } from "@/lib/validators/rhythm";

export type ActivityColumns = {
  name: string;
  notes: string | null;
  priority: number;
  default_skill_tags: string[];
  scheduled_times: string[];
  /** Same length as scheduled_times; "" = no end (migration 0032). */
  scheduled_end_times: string[];
  reminders: Reminder[];
  track_on_grid: boolean;
  auto_archive: boolean;
  /** Left out when the form didn't offer it, so saving keeps what's there. */
  place?: string | null;
  entry_kind?: string | null;
  entry_schema?: unknown;
};

const HHMM = /^\d{2}:\d{2}$/;

export function dateField(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/** The end date a form opens with. A one-time activity is saved as ending the day it starts;
 *  nobody typed that, so it's blank, and moving the day leaves nothing behind. */
export const endToShow = (rhythm: Rhythm, start: string, end: string | null): string =>
  rhythm.type === "single" && end === start ? "" : (end ?? "");

/** Where a one-time thing ends once it starts on another day: an event stays as long as it was,
 *  and a single day stays one. */
export function movedEnd(start: string, end: string, to: string): string {
  if (!end || !to) return end;
  if (end === start) return "";
  if (!start || end < start) return end >= to ? end : "";
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
  return new Date(day(to) + day(end) - day(start)).toISOString().slice(0, 10);
}

export function clampInt(
  value: FormDataEntryValue | null,
  min: number,
  max: number,
  fallback: number
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.round(n), min), max);
}

/** Pairs each start time with its end, dropping slots without a real start. */
function readTimes(fd: FormData): { starts: string[]; ends: string[] } {
  const ends = fd.getAll("scheduledEndTime").map(String);
  const slots = fd
    .getAll("scheduledTime")
    .map((s, i) => [String(s), HHMM.test(ends[i] ?? "") ? ends[i] : ""])
    .filter(([s]) => HHMM.test(s));
  return { starts: slots.map((s) => s[0]), ends: slots.map((s) => s[1]) };
}

function readReminders(fd: FormData): Reminder[] {
  const [days, hours, minutes] = ["reminderDays", "reminderHours", "reminderMinutes"].map((k) => fd.getAll(k));
  return days.slice(0, Math.min(hours.length, minutes.length)).map((d, i) => ({
    days: clampInt(d, 0, 30, 0),
    hours: clampInt(hours[i], 0, 23, 0),
    minutes: clampInt(minutes[i], 0, 59, 0),
  }));
}

/** The builder's inputs are missing until an existing form or workout has loaded: leave it alone then. */
function readEntry(fd: FormData): { error: string } | { fields: Pick<ActivityColumns, "entry_kind" | "entry_schema"> } {
  if (!fd.has("entryKind")) return { fields: {} };
  const kind = String(fd.get("entryKind") ?? "");
  if (!isEntryKind(kind)) return { fields: { entry_kind: null, entry_schema: null } };
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("entrySchema") ?? "null"));
  } catch {
    return { error: "The form setup couldn't be read." };
  }
  const parsed = parseEntrySchema(kind, raw);
  return parsed.ok ? { fields: { entry_kind: kind, entry_schema: parsed.value } } : { error: parsed.error };
}

export function readActivityForm(
  fd: FormData,
  /** A draft keeps what it can instead of failing. */
  { draft = false }: { draft?: boolean } = {}
): { error: string } | { columns: ActivityColumns } {
  const text = (k: string) => String(fd.get(k) ?? "").trim();
  const on = (k: string) => String(fd.get(k)) === "true";

  const name = text("name");
  if (!name) return { error: draft ? "Give your draft a name so you can find it later." : "Activity name is required." };
  if (name.length > 120) return { error: "Name is too long (max 120)." };
  if (text("notes").length > 2000) return { error: "Notes are too long (max 2000)." };
  if (text("place").length > 120) return { error: "Where is too long (max 120)." };

  const reminders = remindersSchema.safeParse(readReminders(fd));
  if (!reminders.success && !draft) return { error: "One of the reminders is invalid." };
  const entry = readEntry(fd);
  if ("error" in entry && !draft) return entry;

  const { starts, ends } = readTimes(fd);
  return {
    columns: {
      name,
      notes: text("notes") || null,
      priority: clampInt(fd.get("priority"), 1, 3, 2),
      default_skill_tags: Array.from(new Set(fd.getAll("tag").map((t) => String(t).trim()).filter(Boolean))),
      scheduled_times: starts,
      scheduled_end_times: ends,
      reminders: reminders.success ? reminders.data : [],
      track_on_grid: on("trackOnGrid"),
      auto_archive: on("autoArchive"),
      ...(fd.has("place") ? { place: text("place") || null } : {}),
      ...("error" in entry ? {} : entry.fields),
    },
  };
}

/** The rhythm the form describes. "Pick Dates" is stored as one Once per date. */
export function readRhythm(fd: FormData): { error: string } | { rhythm: Rhythm } {
  const times = readTimes(fd).starts.length;
  const type = String(fd.get("rhythmType") ?? "single");
  let candidate: unknown;
  switch (type) {
    case "single":
    case "selection":
      candidate = { type: "single" };
      break;
    case "daily":
      // Several times a day is so many times per day, so each one can be ticked off.
      candidate = times > 1 ? { type: "frequency", count: times, perCount: 1, perUnit: "days" } : { type: "daily" };
      break;
    case "weekdays":
      candidate = { type: "weekdays", days: fd.getAll("weekday").map(String) };
      break;
    case "interval":
      candidate = { type: "interval", days: clampInt(fd.get("intervalDays"), 1, 365, 2) };
      break;
    case "frequency":
      candidate = {
        type: "frequency",
        count: clampInt(fd.get("frequencyCount"), 1, 99, 3),
        perCount: clampInt(fd.get("frequencyPerCount"), 1, 99, 1),
        perUnit: String(fd.get("frequencyPerUnit") ?? "weeks"),
      };
      break;
    default:
      return { error: `Unknown rhythm type: ${type}` };
  }
  const parsed = rhythmSchema.safeParse(candidate);
  return parsed.success ? { rhythm: parsed.data } : { error: parsed.error.issues[0]?.message ?? "Invalid rhythm." };
}

/** The same value whatever order its keys are in (the database reorders them). */
export function sameValue(a: unknown, b: unknown): boolean {
  const flat = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(flat).join()}]`
      : v && typeof v === "object"
        ? `{${Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([x], [y]) => (x < y ? -1 : 1))
            .map(([k, x]) => `${k}:${flat(x)}`)
            .join()}}`
        : (JSON.stringify(v) ?? "null");
  return flat(a ?? null) === flat(b ?? null);
}
