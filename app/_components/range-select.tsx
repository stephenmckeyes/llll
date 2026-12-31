"use client";

// How far back Streaks looks, in the same row as its dates. Shared with friends' and groups' Streaks.

import { STREAKS_RANGE_LABEL, STREAKS_RANGES, type StreaksRange } from "@/lib/domain/streaks-range";

export function RangeSelect({ range, onChange }: { range: StreaksRange; onChange: (r: StreaksRange) => void }) {
  return (
    <select
      value={range}
      aria-label="Range"
      onChange={(e) => onChange(e.target.value as StreaksRange)}
      className="tap shrink-0 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900"
    >
      {STREAKS_RANGES.map((r) => (
        <option key={r} value={r}>
          {STREAKS_RANGE_LABEL[r]}
        </option>
      ))}
    </select>
  );
}
