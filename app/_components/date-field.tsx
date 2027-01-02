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
      className={`relative inline-flex shrink-0 items-center justify-center font-semibold hover:bg-zinc-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-zinc-900 dark:hover:bg-zinc-900 dark:has-[:focus-visible]:ring-zinc-50 ${width}`}
    >
      <span aria-hidden className="font-display truncate tabular-nums">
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
