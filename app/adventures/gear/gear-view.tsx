"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { setGear } from "@/app/actions/kit";
import { GEAR_GROUPS } from "@/lib/domain/kit";

/** Saves on every tap; a tap that fails goes back. */
export function GearView({ initial }: { initial: string[] }) {
  const [mine, setMine] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  function toggle(key: string) {
    const have = !mine.includes(key);
    const put = (on: boolean) => setMine((xs) => (on ? [...xs.filter((x) => x !== key), key] : xs.filter((x) => x !== key)));
    put(have);
    setFailed(false);
    start(async () => {
      const r = await setGear(key, have).catch(() => ({ error: "" }));
      if ("error" in r) {
        put(!have);
        setFailed(true);
      }
    });
  }
  return (
    <div className="flex flex-col gap-6">
      {GEAR_GROUPS.map((g) => (
        <section key={g.name} className="flex flex-col gap-2">
          <h2 className="font-medium">{g.name}</h2>
          <div className="flex flex-wrap gap-2">
            {g.items.map((i) => {
              const on = mine.includes(i.key);
              return (
                <button
                  key={i.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(i.key)}
                  className={`min-h-11 rounded-full border px-4 text-sm font-medium ${
                    on
                      ? "border-emerald-700 bg-emerald-700 text-white dark:border-emerald-600 dark:bg-emerald-600"
                      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {i.name}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {failed && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          Couldn&rsquo;t save the last tap. Try again.
        </p>
      )}
      <Link
        href="/adventures?gear=mine"
        className="flex min-h-11 items-center self-start rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        See adventures I have the gear for
      </Link>
    </div>
  );
}
