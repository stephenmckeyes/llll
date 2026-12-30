"use client";

// What happens to a missed activity: pushed to tomorrow or dropped, and for a repeating one,
// whether the days after it move too.

import type { RhythmKind } from "./activity-form-fields";

export function RolloverButtonGroup({
  rhythmKind,
  rolloverMissedDays,
  setRolloverMissedDays,
  rolloverChangeRhythm,
  setRolloverChangeRhythm,
}: {
  rhythmKind: RhythmKind;
  rolloverMissedDays: boolean;
  setRolloverMissedDays: (v: boolean) => void;
  rolloverChangeRhythm: boolean;
  setRolloverChangeRhythm: (v: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Pair
        on={rolloverMissedDays}
        set={setRolloverMissedDays}
        onLabel="Push Tomorrow if Missed"
        off="Drop if Missed"
      />
      {rhythmKind !== "single" && (
        <Pair
          on={rolloverChangeRhythm}
          set={setRolloverChangeRhythm}
          onLabel="Change rhythm"
          off="Keep rhythm"
        />
      )}
    </div>
  );
}

/** On on the left, off on the right (asked for this way round). */
function Pair({
  on,
  set,
  onLabel,
  off,
}: {
  on: boolean;
  set: (v: boolean) => void;
  onLabel: string;
  off: string;
}) {
  return (
    <div className="flex gap-1.5">
      {([true, false] as const).map((v) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => set(v)}
          aria-pressed={on === v}
          className={`flex-1 touch-manipulation rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors ${
            on === v
              ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
              : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          }`}
        >
          {v ? onLabel : off}
        </button>
      ))}
    </div>
  );
}
