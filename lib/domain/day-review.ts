// Looking back at a day (migration 0129), and where a place typed while planning goes.

/** One thing from that day, and for what got done, whether it was worth it. */
export type DayItem = { id: string; name: string; status: "completed" | "missed"; glad: boolean | null };

/** The day to plan after a review: today in the morning, tomorrow from noon on. */
export function dayToPlan(hour: number): "today" | "tomorrow" {
  return hour < 12 ? "today" : "tomorrow";
}

/** How often something was worth it: [worth it, answered]. */
export type GladTally = Record<string, [number, number]>;

export function tallyGlad(rows: ReadonlyArray<{ activity_id: string; glad: boolean | null }>): GladTally {
  const out: GladTally = {};
  for (const r of rows) {
    if (r.glad === null) continue;
    const t = (out[r.activity_id] ??= [0, 0]);
    if (r.glad) t[0] += 1;
    t[1] += 1;
  }
  return out;
}

/** "Worth it 5 of 6 times". One answer says too little to repeat back. */
export function gladLine(t: [number, number] | undefined): string | null {
  return t && t[1] >= 2 ? `Worth it ${t[0]} of ${t[1]} times` : null;
}

/**
 * Where a place typed in Plan is saved. The first place an activity gets is the
 * activity's own, and so is any change to a one-off. A different place for
 * something that repeats is for that day only. `day: ""` = nowhere, just that day;
 * `day: null` = back to the usual one.
 */
export function placeToSave(
  typed: string,
  activity: { place: string | null; repeats: boolean }
): { activity?: string | null; day: string | null } {
  const place = typed.trim();
  const usual = activity.place?.trim() ?? "";
  if (!activity.repeats || !usual) return { activity: place || null, day: null };
  return { day: place === usual ? null : place };
}
