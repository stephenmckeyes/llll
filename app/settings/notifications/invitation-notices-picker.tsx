"use client";

import { useState, useTransition } from "react";

import { Segmented } from "@/app/_components/segmented";
import { setNewInvitationNoticesEnabled } from "@/app/actions/invitations";

const OPTIONS = [
  ["on", "Notify me"],
  ["off", "Don't notify me"],
] as const;

export function InvitationNoticesPicker({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className={`flex flex-col gap-1 ${pending ? "opacity-60" : ""}`}>
      <Segmented
        options={OPTIONS}
        value={on ? "on" : "off"}
        onChange={(v) => {
          const next = v === "on";
          if (next === on) return;
          const prev = on;
          setOn(next);
          setError(null);
          startTransition(async () => {
            const res = await setNewInvitationNoticesEnabled(next);
            if ("error" in res) {
              setOn(prev);
              setError(res.error);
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
