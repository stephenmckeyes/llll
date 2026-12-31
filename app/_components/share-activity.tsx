"use client";

// "Share" on an activity: friends who are on Mission one tap each, and a link or a picture for
// anyone who isn't (user, Dec 31). With no friends yet it goes straight to the link.

import { useEffect, useState } from "react";

import { getActivityFriends, shareActivity, unshareActivity } from "@/app/actions/sharing";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

import { ShareLinkSheet } from "./share-link";
import { ShareWith, type Friend } from "./share-with";

export function ShareActivity({ activityId, name, onClose }: { activityId: string; name: string; onClose: () => void }) {
  useBodyScrollLock();
  const [who, setWho] = useState<{ friends: Friend[]; shared: string[] } | null>(null);
  const [link, setLink] = useState(false);

  useEffect(() => {
    let live = true;
    getActivityFriends(activityId)
      .catch(() => ({ friends: [], shared: [] }))
      .then((r) => live && setWho(r));
    return () => {
      live = false;
    };
  }, [activityId]);
  useEffect(() => {
    if (link) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [link, onClose]);

  if (link || who?.friends.length === 0) return <ShareLinkSheet kind="activity" refId={activityId} onClose={onClose} />;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94svh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl bg-white p-5 pb-8 shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="share-title" className="break-words text-xl font-semibold tracking-tight">
              Share {name}
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">They see all of it, and when you do it.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="tap -mr-1 rounded-md px-2 text-xl leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
            ×
          </button>
        </div>
        {who ? (
          <ShareWith friends={who.friends} shared={who.shared} onShare={(id) => shareActivity(activityId, id)} onStop={(id) => unshareActivity(activityId, id)} />
        ) : (
          <p className="min-h-14 text-sm text-zinc-500">Getting your friends…</p>
        )}
        <button
          type="button"
          onClick={() => setLink(true)}
          className="min-h-12 rounded-lg border border-zinc-300 px-4 text-base font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Someone who isn’t on Mission
        </button>
      </div>
    </div>
  );
}
