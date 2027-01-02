"use client";

// ---------------------------------------------------------------------------
// What the coaches pages share: the list of coaches (on the Coaches tab, and on
// its own page when someone comes from a level), a coach's card, and starting to
// talk to one, which asks once to read the disclaimer.
// ---------------------------------------------------------------------------

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { startCoaching, type CoachDirectoryEntry, type CoachReview } from "@/app/actions/coaches";
import { TermsModal } from "@/app/_components/agreement-prompts";
import { Avatar } from "@/app/_components/avatar";
import { PendingLink } from "@/app/_components/pending-link";
import { COACHING_CLIENT_DISCLAIMER, needsAck } from "@/lib/domain/agreements";
import { SPECIALTIES, specialtyEmoji, specialtyName, type Specialty } from "@/lib/domain/coach-specialties";

export const PRIMARY =
  "inline-flex min-h-11 touch-manipulation items-center justify-center rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
/** A small thing to do, beside others. */
export const QUIET =
  "min-h-11 touch-manipulation rounded-md px-2.5 text-sm font-medium text-zinc-700 underline-offset-2 hover:bg-zinc-100 hover:underline disabled:opacity-60 dark:text-zinc-300 dark:hover:bg-zinc-900";

export function priceLabel(amount: number | null, unit: "day" | "week" | null): string {
  if (amount == null || unit == null) return "Ask for a price";
  const n = Number(amount);
  if (n === 0) return "Free";
  return `${Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`} a ${unit}`;
}

export function CoachStatusBadge({ status }: { status: "pending" | "verified" | "rejected" }) {
  const cls =
    status === "verified"
      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
      : status === "rejected"
        ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
        : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300";
  return (
    <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>
      {status === "verified" ? "Listed" : status === "rejected" ? "Not approved" : "Waiting for review"}
    </span>
  );
}

export const chip = (on: boolean) =>
  `min-h-11 shrink-0 touch-manipulation whitespace-nowrap rounded-full border px-3.5 text-sm ${
    on
      ? "border-zinc-900 bg-zinc-900 font-medium text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;

export function Specialties({ keys }: { keys: Specialty[] }) {
  if (keys.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
      {keys.map((k) => (
        <span key={k} className="whitespace-nowrap">
          <span aria-hidden>{specialtyEmoji(k)}</span> {specialtyName(k)}
        </span>
      ))}
    </p>
  );
}

export const nameOf = (p: { displayName: string | null; username: string | null }, or = "Coach") =>
  p.displayName ?? (p.username ? `@${p.username}` : or);

export function CoachPhoto({ coach, big = false }: { coach: Pick<CoachDirectoryEntry, "photoUrl" | "userId" | "displayName" | "username">; big?: boolean }) {
  return coach.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={coach.photoUrl} alt="" className={`${big ? "h-24 w-24" : "h-16 w-16"} shrink-0 rounded-full object-cover`} />
  ) : (
    <Avatar id={coach.userId} name={nameOf(coach)} size="lg" />
  );
}

export function Rating({ coach }: { coach: Pick<CoachDirectoryEntry, "ratingAvg" | "ratingCount"> }) {
  if (coach.ratingCount === 0) return null;
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden className="text-amber-500">★</span> {coach.ratingAvg}{" "}
      <span className="text-zinc-600 dark:text-zinc-400">
        ({coach.ratingCount} {coach.ratingCount === 1 ? "review" : "reviews"})
      </span>
    </span>
  );
}

export function ReviewList({ reviews }: { reviews: CoachReview[] }) {
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
      {reviews.map((r, i) => (
        <li key={i} className="flex flex-col gap-0.5 py-3 text-sm">
          <span>
            <span aria-label={`${r.rating} of 5 stars`} className="text-amber-500">
              {"★".repeat(r.rating)}
              <span className="text-zinc-300 dark:text-zinc-700">{"★".repeat(5 - r.rating)}</span>
            </span>{" "}
            <span className="font-medium">{r.reviewerName}</span>
          </span>
          {r.body && <span className="whitespace-pre-wrap break-words text-zinc-700 dark:text-zinc-300">{r.body}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Start talking to a coach. Render `asking` somewhere on the page. */
export function useEngage(acks: Record<string, number>) {
  const router = useRouter();
  const [accepted, setAccepted] = useState(!needsAck(acks, COACHING_CLIENT_DISCLAIMER));
  const [wanted, setWanted] = useState<string | null>(null);
  const [going, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function go(coachId: string) {
    setError(null);
    start(async () => {
      const r = await startCoaching(coachId);
      if ("error" in r) setError(r.error);
      else router.push(`/friends/coaches/${coachId}/chat`);
    });
  }
  return {
    engage: (coachId: string) => (accepted ? go(coachId) : setWanted(coachId)),
    going,
    asking: (
      <>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {wanted && (
          <TermsModal
            agreement={COACHING_CLIENT_DISCLAIMER}
            onCancel={() => setWanted(null)}
            onAccept={() => {
              setAccepted(true);
              setWanted(null);
              go(wanted);
            }}
          />
        )}
      </>
    ),
  };
}

/** Below this many coaches there's nothing to search through. */
const SEARCH_FROM = 8;

/** Every listed coach. Filters only show what someone here coaches, so none leads nowhere. */
export function CoachDirectory({
  directory,
  start = null,
  level = null,
}: {
  directory: CoachDirectoryEntry[];
  start?: Specialty | null;
  /** The level someone came from, so a profile leads back to these. */
  level?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<Specialty | null>(start);
  const offered = SPECIALTIES.filter((s) => s.key === start || directory.some((c) => c.specialties.includes(s.key)));
  const q = query.trim().toLowerCase();
  const found = directory.filter(
    (c) =>
      (!only || c.specialties.includes(only)) &&
      [c.displayName, c.username, c.bio, ...c.specialties.map(specialtyName)].some((x) => (x ?? "").toLowerCase().includes(q))
  );

  return (
    <div className="flex flex-col gap-3">
      {directory.length >= SEARCH_FROM && (
        <input
          type="search"
          aria-label="Search coaches"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or what they coach"
          className="min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
        />
      )}
      {offered.length > 1 && (
        <div className="-mx-6 flex gap-1.5 overflow-x-auto px-6 [scrollbar-width:none]">
          <button type="button" aria-pressed={!only} onClick={() => setOnly(null)} className={chip(!only)}>
            Everyone
          </button>
          {offered.map((s) => (
            <button key={s.key} type="button" aria-pressed={only === s.key} onClick={() => setOnly(s.key)} className={chip(only === s.key)}>
              <span aria-hidden>{s.emoji}</span> {s.name}
            </button>
          ))}
        </div>
      )}
      {found.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-zinc-100 px-6 py-8 text-center dark:bg-zinc-900">
          <p className="text-zinc-700 dark:text-zinc-300">
            {directory.length === 0
              ? "The first coaches are on their way."
              : only && !q
                ? `No ${specialtyName(only).toLowerCase()} coach yet.`
                : "No coach matches that."}
          </p>
          {directory.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setOnly(null);
                setQuery("");
              }}
              className={PRIMARY}
            >
              See everyone
            </button>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {found.map((c) => (
            <CoachCard key={c.userId} coach={c} href={`/friends/coaches/${c.userId}${level ? `?level=${level}` : ""}`} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** A coach at a glance. The whole card opens their profile, where you can write to them. */
export function CoachCard({
  coach,
  href,
}: {
  coach: CoachDirectoryEntry;
  /** Left out = shown as it will look, with nothing to press. */
  href?: string;
}) {
  const body = (
    <>
      <CoachPhoto coach={coach} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-display break-words text-xl font-semibold leading-tight">{nameOf(coach)}</span>
        <Specialties keys={coach.specialties} />
        <span className="flex flex-wrap gap-x-3 text-sm">
          <span className="font-semibold">{priceLabel(coach.priceAmount, coach.priceUnit)}</span>
          <Rating coach={coach} />
        </span>
      </span>
    </>
  );
  const bio = coach.bio && (
    <span className="mt-3 line-clamp-3 whitespace-pre-wrap break-words text-sm text-zinc-700 dark:text-zinc-300">{coach.bio}</span>
  );
  return (
    <li className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      {href ? (
        <PendingLink href={href} className="group block hover:bg-zinc-50 dark:hover:bg-zinc-900">
          <span className="block px-4 pb-3 pt-4">
            <span className="flex items-start gap-4">{body}</span>
            {bio}
          </span>
          <span className="flex min-h-11 items-center justify-between border-t border-zinc-200 px-4 text-sm font-semibold dark:border-zinc-800">
            See full profile
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="h-5 w-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </span>
        </PendingLink>
      ) : (
        <div className="p-4">
          <span className="flex items-start gap-4">{body}</span>
          {bio}
        </div>
      )}
    </li>
  );
}
