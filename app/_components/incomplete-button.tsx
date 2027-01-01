"use client";

// The "Unlabeled" button beside Today in every view: past days nobody marked done or
// missed. On a day or two it goes to the first of them on the calendar; once there are
// more, to the catch-up page (lib/domain/unlabeled.ts). With nothing to mark it's gone.
//
// Marking one tells it right away (lib/ui/instance-resolved-event.ts), so the number drops
// and the next tap goes on to the next one. Whatever the server says later wins.

import Link from "next/link";
import { useEffect, useState } from "react";

import { unlabeledHref, type UnlabeledInfo } from "@/lib/domain/unlabeled";
import { subscribeInstanceResolved } from "@/lib/ui/instance-resolved-event";

import { LinkLoadingBar } from "./loading-bar";

export type IncompleteInfo = UnlabeledInfo;

const NONE: ReadonlySet<string> = new Set();

export function IncompleteButton({
  info,
  onJump,
  readOnly = false,
}: {
  info: IncompleteInfo;
  /** Where a day can be shown without loading a page. */
  onJump?: (date: string) => void;
  /** Someone else's calendar: always the day, never the catch-up page. */
  readOnly?: boolean;
}) {
  const [seen, setSeen] = useState(info);
  const [count, setCount] = useState(info.count);
  /** Marked since the server last said. */
  const [marked, setMarked] = useState(NONE);
  if (seen !== info) {
    setSeen(info);
    setCount(info.count);
    setMarked(NONE);
  }

  useEffect(
    () =>
      subscribeInstanceResolved(({ wasUnlabeled, delta = -1, instanceId }) => {
        if (!wasUnlabeled) return;
        setCount((c) => Math.max(0, c + delta));
        setMarked((prev) => {
          const next = new Set(prev);
          if (delta < 0) next.add(instanceId);
          else next.delete(instanceId);
          return next;
        });
      }),
    []
  );

  const day = info.few?.find((x) => !marked.has(x.id))?.day ?? info.oldestDate;
  if (count === 0 || !day) return null;

  const look =
    "relative inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900";
  const label = `${count} unlabeled`;
  const inside = (
    <>
      Unlabeled
      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
        {count > 99 ? "99+" : count}
      </span>
    </>
  );

  if (onJump && (readOnly || info.few))
    return (
      <button type="button" onClick={() => onJump(day)} aria-label={label} className={look}>
        {inside}
      </button>
    );
  return (
    <Link href={unlabeledHref({ few: info.few, oldestDate: day })} aria-label={label} className={look}>
      {inside}
      <LinkLoadingBar />
    </Link>
  );
}
