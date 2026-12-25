"use client";

// Reviews that finished and haven't been opened yet: View or Dismiss.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { markReviewSeen } from "@/app/actions/reviews";
import { CADENCE_LABEL, periodLabel, type Period } from "@/lib/domain/reviews";

export function NewReviews({ reviews }: { reviews: Period[] }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const shown = reviews.filter((r) => !gone.includes(r.cadence));
  if (shown.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Reviews</h2>
      <ul className="flex flex-col gap-2">
        {shown.map((r) => (
          <li
            key={r.cadence}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800"
          >
            <span className="min-w-0 text-sm">
              <span className="block font-medium">{CADENCE_LABEL[r.cadence]} review</span>
              <span className="block text-xs text-zinc-500">{periodLabel(r)}</span>
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  setGone((g) => [...g, r.cadence]);
                  const res = await markReviewSeen(r.cadence, r.start).catch(() => null);
                  if (!res || "error" in res) setGone((g) => g.filter((x) => x !== r.cadence));
                  else router.refresh();
                }}
                className="min-h-11 touch-manipulation rounded-md px-3 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                Dismiss
              </button>
              <Link
                href={`/reviews/${r.cadence}/${r.start}`}
                className="flex min-h-11 items-center rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                View
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
