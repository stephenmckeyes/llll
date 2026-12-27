"use client";

// ---------------------------------------------------------------------------
// InvitationActivity — invitation notices from migration 0088:
// new ones, people joining / leaving / asking to join yours, answers to your
// requests, and chat messages. Tapping one opens the invitation and clears it.
// ✕ clears one without opening; "Dismiss all" clears the section.
// ---------------------------------------------------------------------------

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { dismissInvitationActivityNotices } from "@/app/actions/invitations";
import { PendingLink } from "@/app/_components/pending-link";
import type { InvitationActivityNotice } from "@/lib/domain/invitations";

function fmtDate(d: string): string {
  return new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function verb(n: InvitationActivityNotice): string {
  switch (n.kind) {
    case "new":
      return "invited you to";
    case "joined":
      return "is going to";
    case "left":
      return "is no longer going to";
    case "requested":
      return "asked to join";
    case "accepted":
      return "accepted you for";
    case "declined":
      return "didn’t accept your request for";
    case "message":
      return n.toGroup ? "messaged everyone going to" : "sent you a message about";
  }
}

/** The whole notice opens the invitation, unless it was cancelled. */
function NoticeText({ n, onOpen }: { n: InvitationActivityNotice; onOpen: () => void }) {
  const text = (
    <>
      <span className="font-medium">{n.actorLabel}</span> {verb(n)}{" "}
      <span className="font-medium">“{n.invitationName}”</span>
    </>
  );
  if (n.cancelled) return <p className="text-sm">{text}</p>;
  return (
    <PendingLink
      href={`/friends/invitations?open=${n.invitationId}`}
      onClick={onOpen}
      className="block text-sm after:absolute after:inset-0 after:rounded-md"
    >
      {text}
    </PendingLink>
  );
}

export function InvitationActivity({ notices }: { notices: InvitationActivityNotice[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  function dismiss(id?: string) {
    setBusy(id ?? "all");
    setError(null);
    startTransition(async () => {
      const res = await dismissInvitationActivityNotices(id);
      if ("error" in res) {
        setError(res.error);
      } else {
        setDone((d) => {
          const next = new Set(d);
          for (const n of notices) if (!id || n.id === id) next.add(n.id);
          return next;
        });
        router.refresh();
      }
      setBusy(null);
    });
  }

  const visible = notices.filter((n) => !done.has(n.id));
  if (visible.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Invitations ({visible.length})
        </h2>
        {visible.length > 1 && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => dismiss()}
            className="text-xs text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50"
          >
            {busy === "all" ? "Clearing…" : "Dismiss all"}
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {visible.map((n) => (
          <li
            key={n.id}
            className="relative flex items-center gap-1 rounded-md border border-zinc-200 bg-white py-3 pl-4 pr-1 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
          >
            <div className="min-w-0 flex-1">
              <NoticeText n={n} onOpen={() => void dismissInvitationActivityNotices(n.id)} />
              <p className="truncate text-xs text-zinc-500">
                {n.cancelled
                  ? "Cancelled"
                  : `${fmtDate(n.startDate)} · ${n.locationName}`}
                {["joined", "left", "requested"].includes(n.kind) &&
                  !n.cancelled &&
                  ` · ${n.attendeeCount}${n.capacity ? `/${n.capacity}` : ""} going`}
              </p>
            </div>
            {!n.cancelled && (
              <span aria-hidden className="shrink-0 text-zinc-400">
                ›
              </span>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={() => dismiss(n.id)}
              aria-label="Dismiss"
              className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-800"
            >
              {busy === n.id ? "…" : "✕"}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
