"use client";

// The date in the middle of every calendar's ← → bar: it reads like a label and
// opens the phone's or browser's own date picker when tapped. The width is fixed
// per view, so the arrows never move while stepping through dates.

export function DateField({
  type = "date",
  value,
  label,
  title,
  width,
  onChange,
}: {
  type?: "date" | "month";
  value: string;
  /** What to show, e.g. "Mon, Dec 28". */
  label: string;
  /** For screen readers: what picking a date does. */
  title: string;
  /** A Tailwind width class. */
  width: string;
  onChange: (value: string) => void;
}) {
  return (
    <span
      className={`relative inline-flex min-h-[1.875rem] shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white px-1 text-sm font-medium hover:bg-zinc-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900 dark:has-[:focus-visible]:ring-zinc-50 ${width}`}
    >
      <span aria-hidden className="truncate tabular-nums">
        {label}
      </span>
      <input
        type={type}
        value={value}
        aria-label={title}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          // Phones open their picker by themselves; with a mouse only the hidden
          // calendar icon would.
          if (!window.matchMedia("(pointer: fine)").matches) return;
          try {
            e.currentTarget.showPicker();
          } catch {
            // An old browser: typing still works.
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </span>
  );
}
