// The Add Activity form starts short: a name, Once / Daily / Days per Week, dates, times and
// reminders. Everything else waits behind "More options" unless someone chose to always see
// it (profiles.add_activity_fields, Settings → Add Activity).

import { TAGS_ON } from "./tags";

export const FORM_PARTS = [
  "notes",
  "place",
  "tags",
  "rhythms",
  "priority",
  "streaks",
  "pinned",
  "missed",
  "completion",
  "entry",
  "preview",
] as const;
export type FormPart = (typeof FORM_PARTS)[number];

export const FORM_PART_LABEL: Record<FormPart, { title: string; hint: string }> = {
  notes: { title: "Notes", hint: "Links, steps, anything to remember." },
  place: { title: "Where", hint: "In your own words, like \"coffee shop\". Only you see it." },
  tags: { title: "Tags", hint: "Group activities and color them." },
  rhythms: { title: "Other rhythms", hint: "Pick Dates, Every N Days and Target Count." },
  priority: { title: "My one priority", hint: "First on every day, and highlighted. Only one at a time." },
  streaks: { title: "Streaks", hint: "Show it on Streaks. Normally off." },
  pinned: { title: "Pinned", hint: "Keep it at the top of Total View. Normally off." },
  missed: { title: "If missed", hint: "Push it to tomorrow or drop it. Normally pushed." },
  completion: { title: "How it's completed", hint: "By you or by itself. Normally by you." },
  entry: { title: "Form or workout", hint: "Log answers or sets when you finish. Normally one tap." },
  preview: { title: "Schedule preview", hint: "The next five weeks on a small calendar." },
};

/** Whatever is stored, as known parts in the form's own order. */
export function parseFormParts(raw: unknown): FormPart[] {
  return Array.isArray(raw) ? SHOWN_PARTS.filter((p) => raw.includes(p)) : [];
}

/** The parts the app offers now. */
export const SHOWN_PARTS: readonly FormPart[] = FORM_PARTS.filter((p) => TAGS_ON || p !== "tags");

/** Parts an activity already uses, so editing never hides something that's set. */
export function partsInUse(a: {
  notes: string | null;
  place?: string | null;
  is_priority?: boolean;
  default_skill_tags: string[];
  rhythm: { type: string; perCount?: number; perUnit?: string; period?: string };
  track_on_grid: boolean;
  pinned?: boolean;
  rollover_missed_days: boolean;
  rollover_change_rhythm: boolean;
  completion_mode?: string;
  auto_resolve?: boolean;
  entry_kind?: string | null;
  entry_workout?: unknown;
}): FormPart[] {
  const r = a.rhythm;
  // "Daily" at several times is stored as so many times per day.
  const timesPerDay =
    r.type === "frequency" && (r.perUnit ? r.perUnit === "days" && r.perCount === 1 : r.period === "day");
  const used: Record<FormPart, boolean> = {
    notes: !!a.notes?.trim(),
    place: !!a.place?.trim(),
    priority: !!a.is_priority,
    tags: a.default_skill_tags.length > 0,
    rhythms: r.type === "interval" || (r.type === "frequency" && !timesPerDay),
    streaks: a.track_on_grid,
    pinned: !!a.pinned,
    missed: !a.rollover_missed_days || a.rollover_change_rhythm,
    completion: a.completion_mode ? a.completion_mode !== "mark" : !!a.auto_resolve,
    entry: !!a.entry_kind || !!a.entry_workout,
    preview: false,
  };
  return SHOWN_PARTS.filter((p) => used[p]);
}
