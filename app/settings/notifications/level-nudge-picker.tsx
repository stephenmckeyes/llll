"use client";

import { useState, useTransition } from "react";

import { Segmented } from "@/app/_components/segmented";
import { setLevelNudgeDays } from "@/app/actions/levels";

const OPTIONS = [
  ["30", "30 days"],
  ["60", "60 days"],
  ["90", "90 days"],
  ["180", "180 days"],
  ["off", "Never"],
] as const;

export function LevelNudgePicker({ initial }: { initial: number | null }) {
  const [days, setDays] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className={`flex flex-col gap-1 ${pending ? "opacity-60" : ""}`}>
      <Segmented
        options={OPTIONS}
        value={days === null ? "off" : String(days)}
        onChange={(v) => {
          const next = v === "off" ? null : Number(v);
          const prev = days;
          if (next === prev) return;
          setDays(next);
          setError(null);
          startTransition(async () => {
            const r = await setLevelNudgeDays(next);
            if ("error" in r) {
              setDays(prev);
              setError(r.error);
            }
          });
        }}
      />
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
