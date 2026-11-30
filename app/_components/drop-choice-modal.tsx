"use client";

// ---------------------------------------------------------------------------
// DropChoiceModal — "Drop" asks where the activity goes (migration 0094):
//   - Past    : done with it (history kept; Total View → Past)
//   - Archive : you mean to come back to it (Total View → Archived)
// Cancel is the big, focused, default button so a stray tap never drops
// anything. Either choice takes the activity off the calendar (future
// pending occurrences are cleared; history stays).
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";

export function DropChoiceModal({
  name,
  onCancel,
  onChoose,
}: {
  name: string;
  onCancel: () => void;
  onChoose: (keep: boolean) => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drop-choice-title"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-4 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-950"
      >
        <h2 id="drop-choice-title" className="break-words text-lg font-semibold">
          Drop “{name}”?
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          It comes off your calendar. Its history is kept.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChoose(false)}
            className="flex min-h-[56px] flex-col items-center justify-center rounded-md border border-zinc-300 px-2 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Move to Past
            <span className="text-[11px] font-normal text-zinc-500">Done with it</span>
          </button>
          <button
            type="button"
            onClick={() => onChoose(true)}
            className="flex min-h-[56px] flex-col items-center justify-center rounded-md border border-zinc-300 px-2 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Save to Archive
            <span className="text-[11px] font-normal text-zinc-500">To come back to</span>
          </button>
        </div>
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className="mt-3 min-h-[48px] w-full rounded-md bg-zinc-900 px-4 text-base font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
