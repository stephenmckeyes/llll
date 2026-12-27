"use client";

// Levels with no new result for a while (0110): log one, or dismiss until the
// next result goes stale.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { dismissStaleLevel, type StaleLevel } from "@/app/actions/levels";
import { SPORTS, skillFor } from "@/lib/domain/levels";

export function StaleLevels({ levels }: { levels: StaleLevel[] }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const shown = levels.filter((l) => !gone.includes(l.skill));
  if (shown.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Levels to update</h2>
      <ul className="flex flex-col gap-2">
        {shown.map((l) => {
          const skill = skillFor(l.skill);
          return (
            <li
              key={l.skill}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800"
            >
              <span className="min-w-0 text-sm">
                <span className="block font-medium">
                  <span aria-hidden>{SPORTS[skill.sport].emoji}</span> {skill.name}
                </span>
                <span className="block text-xs text-zinc-500">
                  Last result{" "}
                  {new Date(`${l.lastOn}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}
                </span>
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setGone((g) => [...g, l.skill]);
                    const r = await dismissStaleLevel(l.skill, l.lastOn).catch(() => null);
                    if (!r || "error" in r) setGone((g) => g.filter((x) => x !== l.skill));
                    else router.refresh();
                  }}
                  className="min-h-11 touch-manipulation rounded-md px-3 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                >
                  Dismiss
                </button>
                <Link
                  href={`/levels/${l.skill}`}
                  className="flex min-h-11 items-center rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
                >
                  Update
                </Link>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
