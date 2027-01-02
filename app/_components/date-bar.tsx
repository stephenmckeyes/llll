"use client";

// The top of every calendar: ‹ the date ›, Today when you're somewhere else, and
// Unlabeled at the far end. What you can do there (Plan, Review) and how it's shown
// (List | Hours) share the row under it. Yours, a friend's and a group's all use this.

import Link from "next/link";

import { LinkLoadingBar } from "./loading-bar";

/** A step either way: something to do, or an address. */
type Go = { label: string; onClick: () => void } | { label: string; href: string };

const ARROW =
  "flex w-8 shrink-0 touch-manipulation items-center justify-center text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900";
const TODAY =
  "flex min-h-10 shrink-0 touch-manipulation items-center rounded-md px-1.5 text-sm font-medium text-zinc-600 underline-offset-2 hover:bg-zinc-100 hover:underline dark:text-zinc-400 dark:hover:bg-zinc-900";
/** Plan and Review. */
export const BAR_BUTTON =
  "min-h-10 touch-manipulation rounded-md border border-zinc-300 px-3 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900";

export function DateBar({
  back,
  next,
  today,
  children,
  unlabeled,
  actions,
  chips,
}: {
  back: Go;
  next: Go;
  /** Leave out while today is what's showing. */
  today?: Go | null;
  /** The date: a DateField with `bare`. */
  children: React.ReactNode;
  unlabeled?: React.ReactNode;
  actions?: React.ReactNode;
  chips?: React.ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex h-10 shrink-0 items-stretch overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700">
          <Step go={back} className={ARROW}>
            <Chevron d="M15 6l-6 6 6 6" />
          </Step>
          {children}
          <Step go={next} className={ARROW}>
            <Chevron d="M9 6l6 6-6 6" />
          </Step>
        </div>
        {today && (
          <Step go={today} className={TODAY}>
            Today
          </Step>
        )}
        {unlabeled && <div className="ml-auto flex shrink-0">{unlabeled}</div>}
      </div>
      {(actions || chips) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {actions}
          {chips && <div className="ml-auto shrink-0">{chips}</div>}
        </div>
      )}
    </div>
  );
}

function Step({ go, className, children }: { go: Go; className: string; children: React.ReactNode }) {
  return "href" in go ? (
    <Link href={go.href} aria-label={go.label} className={className}>
      {children}
      <LinkLoadingBar />
    </Link>
  ) : (
    <button type="button" onClick={go.onClick} aria-label={go.label} className={className}>
      {children}
    </button>
  );
}

function Chevron({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4">
      <path d={d} />
    </svg>
  );
}
