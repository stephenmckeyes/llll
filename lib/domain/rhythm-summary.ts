// ---------------------------------------------------------------------------
// rhythm-summary — human-readable one-liner for an activity's schedule.
//
// Used in the All-activities list and (eventually) elsewhere we need a
// short label like "Daily · 7:00 AM" or "Every Mon, Wed, Fri · from May 12".
// ---------------------------------------------------------------------------

import { formatTime, type TimeFormat } from "@/lib/ui/format-time";
import {
  normalizeFrequencyPeriod,
  type Rhythm,
} from "@/lib/validators/rhythm";

const WEEKDAY_LABELS: Record<string, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export function summarizeRhythm(
  rhythm: Rhythm,
  scheduledTimes: string[] = []
): string {
  switch (rhythm.type) {
    case "single":
      return "Once";
    case "daily":
      return "Every day";
    case "weekdays": {
      const week = new Set<string>(rhythm.days);
      const weekend = ["sat", "sun"].filter((d) => week.has(d)).length;
      if (week.size === 7) return "Every day";
      if (week.size === 5 && weekend === 0) return "Weekdays";
      if (week.size === 2 && weekend === 2) return "Weekends";
      const days = rhythm.days
        .map((d) => WEEKDAY_LABELS[d] ?? d)
        .join(", ");
      return `${days}`;
    }
    case "interval":
      return rhythm.days === 1 ? "Every day" : `Every ${rhythm.days} days`;
    case "cycle":
      return `${rhythm.on.length} of every ${rhythm.length} days`;
    case "frequency": {
      const { perCount, perUnit } = normalizeFrequencyPeriod(rhythm);
      // Multi-Daily UX uses frequency-day under the hood; if we know times,
      // surface them in the summary.
      if (perUnit === "days" && perCount === 1 && scheduledTimes.length > 0) {
        return `${rhythm.count}× per day`;
      }
      if (perCount === 1) {
        const singular =
          perUnit === "days" ? "day" : perUnit === "weeks" ? "week" : "month";
        return `${rhythm.count}× per ${singular}`;
      }
      return `${rhythm.count}× per ${perCount} ${perUnit}`;
    }
  }
}

/**
 * Format the date range (start..end) for display. End nullable = open-ended.
 * Singles return just the start date.
 */
export function summarizeDateRange(
  startDate: string,
  endDate: string | null,
  isSingle: boolean
): string {
  if (isSingle) return `on ${shortDate(startDate)}`;
  if (!endDate) return `from ${shortDate(startDate)}`;
  if (endDate === startDate) return `on ${shortDate(startDate)}`;
  return `${shortDate(startDate)} → ${shortDate(endDate)}`;
}

/**
 * Short categorical label for a rhythm — used in the Grid view's
 * "Type" column.
 *
 * Buckets (base rhythm):
 *   - "Daily":        once every day (rhythm.type === 'daily', and the
 *                     1-per-day case of frequency / interval).
 *   - "Specific":     specific weekdays (rhythm.type === 'weekdays').
 *   - "N per Period": every-N-days intervals OR N-times-per-period
 *                     frequency (per user spec, these group together).
 *   - "Once":         single events. Grid view filters these out today,
 *                     so this is mostly defensive — surfacing the label
 *                     elsewhere is harmless.
 *
 * "Multi" prefix: prepended when the activity has more than one time of
 * day (e.g., "Multi Daily", "Multi Specific", "Multi N per Period").
 * For daily activities the form converts multi-times to a frequency
 * rhythm under the hood — that case ALSO returns "Multi Daily" so the
 * two flavors look identical in the grid.
 */
export function rhythmCategoryLabel(
  rhythm: Rhythm,
  scheduledTimes: string[] = []
): string {
  const base = baseCategoryLabel(rhythm);
  // Treat a frequency-day with count > 1 (the form's auto-conversion
  // of "Daily + multi times") as multi too, even if scheduled_times is
  // empty — its rhythm shape alone tells us it's multi-per-day.
  const isAutoMultiDaily =
    rhythm.type === "frequency" &&
    normalizeFrequencyPeriod(rhythm).perUnit === "days" &&
    normalizeFrequencyPeriod(rhythm).perCount === 1 &&
    rhythm.count >= 2;
  const isMulti = scheduledTimes.length > 1 || isAutoMultiDaily;
  // For frequency-day-multi, the "base" is conceptually Daily (we just
  // store it as frequency to drive the X/Y progress UI). Override the
  // base label so it reads "Multi Daily" rather than "Multi N per Period".
  const effectiveBase = isAutoMultiDaily ? "Daily" : base;
  return isMulti ? `Multi ${effectiveBase}` : effectiveBase;
}

function baseCategoryLabel(rhythm: Rhythm): string {
  switch (rhythm.type) {
    case "single":
      return "Once";
    case "daily":
      return "Daily";
    case "weekdays":
      return "Specific";
    case "interval":
      return rhythm.days === 1 ? "Daily" : "N per Period";
    case "cycle":
      return "N per Period";
    case "frequency": {
      const { perCount, perUnit } = normalizeFrequencyPeriod(rhythm);
      if (perUnit === "days" && perCount === 1 && rhythm.count === 1) {
        return "Daily";
      }
      return "N per Period";
    }
  }
}

/**
 * Format scheduled times for display: "8:00 AM, 12:00 PM, 6:00 PM".
 * `format` follows the profile's time_format preference; omit for
 * server-safe browser-locale default (== 'auto').
 */
export function summarizeScheduledTimes(
  times: string[],
  format: TimeFormat = "auto"
): string {
  if (times.length === 0) return "";
  return times.map((t) => formatTime(t, format)).join(", ");
}

// ---------------------------------------------------------------------------

function shortDate(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
