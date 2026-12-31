"use client";

// "Who's doing it with you?": friends as buttons. One tap shares what you do for the mission.

import { useState, useTransition } from "react";

import { shareMission } from "@/app/actions/missions";
import { Avatar } from "@/app/_components/avatar";

export type Friend = { id: string; name: string };

export function ShareWith({ missionId, friends, shared }: { missionId: string; friends: Friend[]; shared: string[] }) {
  const [done, setDone] = useState<string[]>(shared);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1">
        {friends.map((f) => (
          <li key={f.id} className="flex min-h-14 items-center gap-3">
            <Avatar id={f.id} name={f.name} size="sm" />
            <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
            {done.includes(f.id) ? (
              <span className="text-sm text-emerald-700 dark:text-emerald-400">✓ Sees your progress</span>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setBusy(f.id);
                  setError(null);
                  start(async () => {
                    const r = await shareMission(missionId, f.id).catch(() => ({ error: "Couldn't share it. Try again." }));
                    setBusy(null);
                    if ("error" in r) setError(r.error);
                    else setDone((d) => [...d, f.id]);
                  });
                }}
                className="min-h-11 rounded-md border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
              >
                {busy === f.id ? "Sharing…" : "Share"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
