"use client";

import { useState, useTransition } from "react";

import { setSkillFavorite } from "@/app/actions/levels";

/** Keeps this level on the first Levels page. */
export function FavoriteStar({ levelKey, favorite }: { levelKey: string; favorite: boolean }) {
  const [on, setOn] = useState(favorite);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={pending}
      onClick={() => {
        const next = !on;
        setOn(next);
        setFailed(false);
        start(async () => {
          const r = await setSkillFavorite(levelKey, next).catch(() => ({ error: "" }));
          if ("error" in r) {
            setOn(!next);
            setFailed(true);
          }
        });
      }}
      className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm text-zinc-600 dark:text-zinc-400"
    >
      <span aria-hidden className={`text-xl ${on ? "text-amber-500" : ""}`}>
        {on ? "★" : "☆"}
      </span>
      <span aria-live="polite">{failed ? "Try again" : "Favorite"}</span>
    </button>
  );
}
