"use client";

// "⋯" beside Day / Week / Month / Year: the pages you only need now and then,
// and the way back from them.
// Picking one closes the list right away, and "⋯" spins until the page is there.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

export type BarPage = "calendar" | "total" | "grid";

const PAGES: Array<{ id: BarPage; name: string; about: string }> = [
  { id: "calendar", name: "Calendar", about: "Day, week, month and year" },
  { id: "total", name: "Total View", about: "Every activity, in one list" },
  { id: "grid", name: "Streaks", about: "How often each one was kept up" },
];

export function SectionMenu({
  date,
  current,
  onPage,
}: {
  date: string;
  current: BarPage;
  /** A friend's or a group's: change what's shown instead of going to an address. */
  onPage?: (page: BarPage) => void;
}) {
  const [open, setOpen] = useState(false);
  const [going, startGoing] = useTransition();
  const router = useRouter();
  const ref = useRef<HTMLDivElement | null>(null);

  const hrefOf = (id: BarPage) =>
    id === "total" ? "/activities" : `/?view=${id === "grid" ? "grid" : "day"}&date=${date}`;

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="More views"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`tap flex h-full min-h-9 w-11 touch-manipulation items-center justify-center rounded-md border ${
          current !== "calendar"
            ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
            : "border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
        }`}
      >
        {going ? (
          <span
            aria-hidden
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70"
          />
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="h-5 w-5">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        )}
      </button>
      {open && (
        <div className="absolute bottom-full right-0 z-30 mb-2 w-60 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white shadow-lg dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
          {PAGES.map((s) => {
            const look = `flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900 ${
              s.id === current ? "bg-zinc-100 dark:bg-zinc-900" : ""
            }`;
            const body = (
              <>
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="text-xs text-zinc-600 dark:text-zinc-400">{s.about}</span>
              </>
            );
            return onPage ? (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onPage(s.id);
                }}
                className={look}
              >
                {body}
              </button>
            ) : (
              <Link
                key={s.id}
                href={hrefOf(s.id)}
                onClick={(e) => {
                  setOpen(false);
                  // A new tab or window opens the usual way.
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  if (s.id !== current) startGoing(() => router.push(hrefOf(s.id)));
                }}
                className={look}
              >
                {body}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
