"use client";

// Friends who came in through a link you sent (0135).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { clearLinkJoin } from "@/app/actions/share-links";

export function LinkJoins({ joins }: { joins: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const shown = joins.filter((j) => !gone.includes(j.id));
  if (shown.length === 0) return null;
  const clear = async (id: string) => {
    setGone((g) => [...g, id]);
    const r = await clearLinkJoin(id).catch(() => null);
    if (!r || "error" in r) setGone((g) => g.filter((x) => x !== id));
    else router.refresh();
  };
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold tracking-tight">New friends</h2>
      <ul className="flex flex-col gap-2">
        {shown.map((j) => (
          <li key={j.id} className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
            <span className="min-w-0 break-words">
              <span className="font-medium">{j.name}</span> joined from your link. You’re friends now.
            </span>
            <span className="flex shrink-0 gap-2">
              <button type="button" onClick={() => void clear(j.id)} className="min-h-11 touch-manipulation rounded-md px-3 font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900">
                Dismiss
              </button>
              <Link
                href={`/friends/${j.id}`}
                onClick={() => void clearLinkJoin(j.id).catch(() => {})}
                className="flex min-h-11 items-center rounded-md bg-zinc-900 px-4 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                See them
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
