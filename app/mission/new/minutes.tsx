"use client";

// How long one thing in the week takes. Its own control: inside the name it looked like text
// you couldn't change (a friend of the user's, Dec 31).

const STEP = 5;
const MOST = 600;
const button =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white text-xl leading-none hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900";

export function Minutes({ of, value, onChange }: { of: string; value: number; onChange: (m: number) => void }) {
  const set = (m: number) => onChange(Math.min(MOST, Math.max(0, m)));
  return (
    <div role="group" aria-label={`How long: ${of}`} className="flex items-center gap-2">
      <button type="button" aria-label={`${STEP} minutes less`} disabled={value === 0} onClick={() => set(Math.ceil(value / STEP) * STEP - STEP)} className={button}>
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        enterKeyHint="done"
        value={value || ""}
        placeholder="Any"
        aria-label="Minutes"
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(Number(e.target.value.replace(/\D/g, "").slice(0, 3)))}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-11 w-16 rounded-lg border border-zinc-300 bg-white text-center text-base font-medium focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50"
      />
      <button type="button" aria-label={`${STEP} minutes more`} disabled={value >= MOST} onClick={() => set(Math.floor(value / STEP) * STEP + STEP)} className={button}>
        +
      </button>
      <span className="text-sm text-zinc-600 dark:text-zinc-400">minutes</span>
    </div>
  );
}
