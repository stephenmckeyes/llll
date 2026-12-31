// ---------------------------------------------------------------------------
// How far back Streaks looks. No "use client", so the settings page, the page
// that reads the address and the bar at the bottom all share it.
// The address and the profile's column hold the same words.
// ---------------------------------------------------------------------------

export const STREAKS_RANGES = ["day", "week", "month", "custom", "total"] as const;
export type StreaksRange = (typeof STREAKS_RANGES)[number];

export function isStreaksRange(v: unknown): v is StreaksRange {
  return typeof v === "string" && (STREAKS_RANGES as readonly string[]).includes(v);
}

export const STREAKS_RANGE_LABEL: Record<StreaksRange, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  custom: "Custom",
  total: "All time",
};
