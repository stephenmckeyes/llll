"use client";

// Rows for optional things: the title on the left, and what it's set to on the
// right. A row is a switch, or opens in place to show its choices.

import { useId, useState } from "react";

const rowClasses =
  "flex min-h-11! w-full touch-manipulation items-center justify-between gap-3 px-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900";

export function OptionRows({ children }: { children: React.ReactNode }) {
  return <div className="divide-y divide-zinc-200 dark:divide-zinc-800">{children}</div>;
}

/** The knob itself. The button around it carries role="switch". */
export function SwitchMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
        on ? "justify-end bg-emerald-700 dark:bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
      }`}
    >
      <span className="h-5 w-5 rounded-full bg-white dark:bg-zinc-950" />
    </span>
  );
}

export function SwitchRow({
  title,
  on,
  set,
}: {
  title: string;
  on: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => set(!on)} className={rowClasses}>
      <span className="text-sm">{title}</span>
      <SwitchMark on={on} />
    </button>
  );
}

export function OpenRow({
  title,
  value,
  children,
}: {
  title: string;
  /** What it's set to now. */
  value: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={rowClasses}
      >
        <span className="shrink-0 text-sm">{title}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          <span className="truncate">{value}</span>
          <Chevron open={open} />
        </span>
      </button>
      <Reveal id={id} open={open}>
        <div className="px-3 pb-3">{children}</div>
      </Reveal>
    </div>
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** Slides open and shut. What's inside stays mounted, so its inputs still submit. */
export function Reveal({
  id,
  open,
  children,
}: {
  id?: string;
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      inert={!open}
      className="grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
      style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
