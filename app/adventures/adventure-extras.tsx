"use client";

// ---------------------------------------------------------------------------
// Pieces of the adventure detail + tab added after v1 (migration 0098):
//   ConditionsSection — dated "what it was like" reports, newest first
//   GoingSection      — upcoming invitations to this adventure you can see
//   FeedbackSection   — suggest an edit / report a problem, and its outcome
//   FeedbackQueue     — admin: those suggestions + reports, Apply / Dismiss
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import {
  deleteAdventureCondition,
  getAdventureConditions,
  getMyAdventureFeedback,
  reportAdventureCondition,
  reportAdventureProblem,
  resolveAdventureFeedback,
  type AdventureCondition,
  type AdventureFeedback,
  type MyAdventureFeedback,
} from "@/app/actions/adventures";
import { getAdventureInvitations } from "@/app/actions/invitations";
import {
  CONDITION_LABEL,
  CONDITION_STATUSES,
  PROBLEM_LABEL,
  PROBLEM_REASONS,
  adventureToInput,
  daysAgoLabel,
  describeAdventureChanges,
  isFreshCondition,
  type Adventure,
  type ConditionStatus,
  type ProblemReason,
} from "@/lib/domain/adventures";
import type { Invitation } from "@/lib/domain/invitations";

const smallBtn =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const inputCls =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const headCls = "text-xs uppercase tracking-wide text-zinc-500";
const errCls = "text-sm text-red-700 dark:text-red-400";

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-xs font-medium ${
    on
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;

export function ConditionsSection({
  adventureId,
  userId,
  isAdmin,
  todayStr,
}: {
  adventureId: string;
  userId: string;
  isAdmin: boolean;
  todayStr: string;
}) {
  const router = useRouter();
  const [reports, setReports] = useState<AdventureCondition[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [status, setStatus] = useState<ConditionStatus | null>(null);
  const [day, setDay] = useState(todayStr);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    void getAdventureConditions(adventureId).then((r) => live && setReports(r));
    return () => {
      live = false;
    };
  }, [adventureId]);

  function run(fn: () => Promise<{ ok: true } | { error: string }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if ("error" in r) return setError(r.error);
      after?.();
      setReports(await getAdventureConditions(adventureId));
      router.refresh();
    });
  }

  const shown = showAll ? reports ?? [] : (reports ?? []).slice(0, 3);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className={headCls}>Conditions</h3>
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="py-1 text-xs font-medium underline underline-offset-2"
          >
            + Report conditions
          </button>
        )}
      </div>

      {adding && (
        <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
          <div className="flex flex-wrap gap-1.5">
            {CONDITION_STATUSES.map((s) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={chip(status === s)}>
                {CONDITION_LABEL[s]}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={day}
            max={todayStr}
            onChange={(e) => setDay(e.target.value)}
            aria-label="Day you were there"
            className={inputCls}
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="Snow, mud, water levels, crowds, closures…"
            className={inputCls}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending || !status || !day}
              onClick={() =>
                run(
                  () => reportAdventureCondition(adventureId, { status: status!, observedOn: day, body }),
                  () => {
                    setAdding(false);
                    setStatus(null);
                    setBody("");
                    setDay(todayStr);
                  }
                )
              }
              className={primaryBtn}
            >
              {pending ? "Posting…" : "Post"}
            </button>
            <button type="button" disabled={pending} onClick={() => setAdding(false)} className={smallBtn}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className={errCls}>{error}</p>}

      {reports === null ? (
        <p className="text-xs text-zinc-500">Loading…</p>
      ) : reports.length === 0 ? (
        !adding && <p className="text-xs text-zinc-500">No reports yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((r) => (
            <li
              key={r.id}
              className={`rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900 ${
                isFreshCondition(r.observedOn, todayStr) ? "" : "opacity-60"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium">{CONDITION_LABEL[r.status]}</span>
                <span className="text-zinc-500">
                  {daysAgoLabel(r.observedOn, todayStr)} · {r.userId === userId ? "You" : r.name}
                  {(r.userId === userId || isAdmin) && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm("Delete this report?")) run(() => deleteAdventureCondition(r.id));
                      }}
                      className="ml-2 underline-offset-2 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </span>
              </div>
              {r.body && <p className="mt-1 whitespace-pre-wrap break-words">{r.body}</p>}
            </li>
          ))}
          {reports.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll((s) => !s)}
              className="self-start py-1 text-xs font-medium underline underline-offset-2"
            >
              {showAll ? "Show fewer" : `Show all ${reports.length}`}
            </button>
          )}
        </ul>
      )}
    </section>
  );
}

/** Upcoming invitations to this adventure that the viewer can see, with how
 *  many have joined and how many it needs. Renders nothing when there are none. */
export function GoingSection({
  adventureId,
  minPeople,
  todayStr,
}: {
  adventureId: string;
  minPeople: number;
  todayStr: string;
}) {
  const [invs, setInvs] = useState<Invitation[]>([]);
  useEffect(() => {
    let live = true;
    void getAdventureInvitations(adventureId).then((r) => live && setInvs(r));
    return () => {
      live = false;
    };
  }, [adventureId]);
  const upcoming = invs.filter(
    (i) => (i.endDate ?? (i.rhythm.type === "single" ? i.startDate : todayStr)) >= todayStr
  );
  if (upcoming.length === 0) return null;
  return (
    <section>
      <h3 className={headCls}>People going</h3>
      <ul className="mt-1 flex flex-col gap-1">
        {upcoming.map((i) => {
          return (
            <li key={i.id}>
              <Link
                href={`/friends/invitations#inv-${i.id}`}
                className="flex items-center justify-between gap-2 rounded-md bg-zinc-50 px-3 py-2 hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {new Date(`${i.startDate}T00:00:00`).toLocaleDateString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    with {i.hostCommunityName ?? i.hostName ?? "someone"}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {i.attendeeCount} joined
                    {minPeople > 1 ? ` · ${minPeople}+ needed` : ""}
                    {i.capacity !== null && i.attendeeCount >= i.capacity ? " · full" : ""}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium">{i.iAmGoing ? "✓ Going" : "View →"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function FeedbackSection({
  adventureId,
  onSuggestEdit,
}: {
  adventureId: string;
  onSuggestEdit: () => void;
}) {
  const [mine, setMine] = useState<MyAdventureFeedback[]>([]);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ProblemReason | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    void getMyAdventureFeedback(adventureId).then((r) => live && setMine(r));
    return () => {
      live = false;
    };
  }, [adventureId]);

  const edit = mine.find((m) => m.kind === "edit");
  const problem = mine.find((m) => m.kind === "problem");
  const outcome = (m: MyAdventureFeedback, what: string) =>
    m.status === "open"
      ? `${what} is waiting for review.`
      : m.status === "accepted"
        ? `${what} was accepted. Thanks!`
        : `${what} was reviewed and not used.`;

  return (
    <section className="flex flex-col gap-2 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-800">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {edit?.status !== "open" && (
          <button type="button" onClick={onSuggestEdit} className="py-1 font-medium underline underline-offset-2">
            Suggest an edit
          </button>
        )}
        {problem?.status !== "open" && !reporting && (
          <button type="button" onClick={() => setReporting(true)} className="py-1 font-medium underline underline-offset-2">
            Report a problem
          </button>
        )}
      </div>
      {edit && <p className="text-zinc-500">{outcome(edit, "Your suggested edit")}</p>}
      {problem && <p className="text-zinc-500">{outcome(problem, "Your report")}</p>}
      {reporting && (
        <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
          <div className="flex flex-wrap gap-1.5">
            {PROBLEM_REASONS.map((r) => (
              <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={chip(reason === r)}>
                {PROBLEM_LABEL[r]}
              </button>
            ))}
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="What should we know?"
            className={inputCls}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending || !reason}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  const r = await reportAdventureProblem(adventureId, reason!, note);
                  if ("error" in r) return setError(r.error);
                  setReporting(false);
                  setReason(null);
                  setNote("");
                  setMine(await getMyAdventureFeedback(adventureId));
                });
              }}
              className={primaryBtn}
            >
              {pending ? "Sending…" : "Send report"}
            </button>
            <button type="button" disabled={pending} onClick={() => setReporting(false)} className={smallBtn}>
              Cancel
            </button>
          </div>
          {error && <p role="alert" className={errCls}>{error}</p>}
        </div>
      )}
    </section>
  );
}

export function FeedbackQueue({
  feedback,
  adventures,
  onOpen,
}: {
  feedback: AdventureFeedback[];
  adventures: Adventure[];
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (feedback.length === 0) return null;
  const byId = new Map(adventures.map((a) => [a.id, a]));

  function resolve(id: string, decision: "accepted" | "dismissed") {
    setError(null);
    startTransition(async () => {
      const r = await resolveAdventureFeedback(id, decision);
      if ("error" in r) setError(r.error);
      router.refresh();
    });
  }

  return (
    <section className="rounded-md border border-amber-300 p-3 dark:border-amber-800">
      <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
        Suggested edits and reports ({feedback.length})
      </h2>
      {error && <p role="alert" className={`mt-1 ${errCls}`}>{error}</p>}
      <ul className="mt-2 flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
        {feedback.map((f) => {
          const a = byId.get(f.adventureId);
          const rows =
            a && f.changes
              ? describeAdventureChanges(adventureToInput(a), f.changes, (id) => byId.get(id)?.name ?? "Adventure")
              : [];
          return (
            <li key={f.id} className="flex flex-col gap-2 py-3 text-sm">
              <div>
                <button type="button" onClick={() => onOpen(f.adventureId)} className="block text-left font-medium underline-offset-2 hover:underline">
                  {a?.name ?? "Adventure"}
                </button>{" "}
                <span className="text-zinc-500">
                  {f.kind === "edit" ? "Suggested edit" : PROBLEM_LABEL[f.reason ?? "other"]} from {f.from}
                </span>
              </div>
              {f.note && <p className="whitespace-pre-wrap break-words">{f.note}</p>}
              {rows.length > 0 && (
                <dl className="flex flex-col gap-1 text-xs">
                  {rows.map((r) => (
                    <div key={r.label} className="break-words">
                      <dt className="font-medium">{r.label}</dt>
                      <dd>
                        <span className="text-zinc-500 line-through">{r.from}</span> → {r.to}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="flex gap-2">
                <button type="button" disabled={pending} onClick={() => resolve(f.id, "accepted")} className={primaryBtn}>
                  {f.kind === "edit" ? "Apply" : "Mark fixed"}
                </button>
                <button type="button" disabled={pending} onClick={() => resolve(f.id, "dismissed")} className={smallBtn}>
                  Dismiss
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
