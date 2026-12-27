"use client";

// Lets go of a pile of old, unanswered days in one tap, so coming back after a
// break doesn't start with a debt.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { clearOldUnlabeled } from "@/app/actions/start-fresh";

export function StartFresh({ count }: { count: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Mark ${count} days from over a week ago as missed? One-time activities stay on your list.`)) return;
          start(async () => {
            const res = await clearOldUnlabeled();
            if ("error" in res) setError(res.error);
            else router.refresh();
          });
        }}
        className="min-h-11 rounded-md border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        {pending ? "Clearing…" : "Start fresh: clear the old ones"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  );
}
