"use client";

// Friends as rows with one button each: tap to share with them. What's shared is up to
// whoever draws it (a mission, one activity).

import { useState, useTransition } from "react";

import { Avatar } from "./avatar";

export type Friend = { id: string; name: string };
type Result = { error: string } | object;

export function ShareWith({
  friends,
  shared,
  onShare,
  onStop,
}: {
  friends: Friend[];
  shared: string[];
  onShare: (friendId: string) => Promise<Result>;
  /** Left out where it's stopped somewhere else. */
  onStop?: (friendId: string) => Promise<Result>;
}) {
  const [done, setDone] = useState<string[]>(shared);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  function run(id: string, job: (id: string) => Promise<Result>, then: (d: string[]) => string[]) {
    setBusy(id);
    setError(null);
    start(async () => {
      const r = await job(id).catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      setBusy(null);
      if ("error" in r) setError(r.error);
      else setDone(then);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1">
        {friends.map((f) => (
          <li key={f.id} className="flex min-h-14 items-center gap-3">
            <Avatar id={f.id} name={f.name} size="sm" />
            <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
            {done.includes(f.id) ? (
              <>
                <span className="text-sm text-emerald-700 dark:text-emerald-400">✓ {onStop ? "Shared" : "Sees your progress"}</span>
                {onStop && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    aria-label={`Stop sharing with ${f.name}`}
                    onClick={() => run(f.id, onStop, (d) => d.filter((x) => x !== f.id))}
                    className="min-h-11 px-2 text-sm underline underline-offset-2 disabled:opacity-50"
                  >
                    {busy === f.id ? "Stopping…" : "Stop"}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                aria-label={`Share with ${f.name}`}
                onClick={() => run(f.id, onShare, (d) => [...d, f.id])}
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
