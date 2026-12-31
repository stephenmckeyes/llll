// The Add Activity form starts short: a name, how often, dates, times and reminders, and
// Streaks for anything that repeats. Everything else waits behind "+ More options" unless someone chose to always see
// it (profiles.add_activity_fields, Settings → Add Activity).

import { TAGS_ON } from "./tags";

export const FORM_PARTS = [
  "notes",
  "place",
  "tags",
  "streaks",
  "entry",
  "preview",
] as const;
export type FormPart = (typeof FORM_PARTS)[number];

export const FORM_PART_LABEL: Record<FormPart, { title: string; hint: string }> = {
  notes: { title: "Notes", hint: "Links, steps, anything to remember." },
  place: { title: "Where", hint: "In your own words, like \"coffee shop\"." },
  tags: { title: "Tags", hint: "Group activities and color them." },
  streaks: { title: "Streaks", hint: "For one-time activities too. Always there when it repeats." },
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
  default_skill_tags: string[];
  track_on_grid?: boolean;
  entry_kind?: string | null;
  entry_workout?: unknown;
}): FormPart[] {
  const used: Record<FormPart, boolean> = {
    notes: !!a.notes?.trim(),
    place: !!a.place?.trim(),
    tags: a.default_skill_tags.length > 0,
    streaks: !!a.track_on_grid,
    entry: !!a.entry_kind || !!a.entry_workout,
    preview: false,
  };
  return SHOWN_PARTS.filter((p) => used[p]);
}
