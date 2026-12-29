"use client";

// Things you either have or don't, often with a date they run out: first aid,
// avalanche courses, diving cards. Adventures can ask for them. Only names and
// dates are kept, never card numbers.

import { useState } from "react";

import { deleteCertificate, saveCertificate } from "@/app/actions/kit";
import {
  CERTIFICATES,
  OTHER,
  certificateName,
  certificateState,
  usualExpiry,
  type Certificate,
} from "@/lib/domain/kit";

import { box, card, list, primary, quiet, secondary, useSave } from "./health-shared";

const longDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function CertificatesView({ certificates, todayStr }: { certificates: Certificate[]; todayStr: string }) {
  const [editing, setEditing] = useState<Certificate | "new" | null>(null);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <span aria-hidden>📜</span> Certificates
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Adventures show which ones they take. You&rsquo;ll get a notice 60 days before one runs out.
        </p>
      </div>
      {certificates.length > 0 && (
        <ul className={list}>
          {certificates.map((c) => {
            const state = certificateState(c, todayStr);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setEditing(c)}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{certificateName(c)}</span>
                    <span
                      className={`block text-sm ${
                        state === "current" ? "text-zinc-500" : "text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {!c.expiresOn
                        ? c.earnedOn
                          ? `Earned ${longDate(c.earnedOn)}`
                          : "Doesn't expire"
                        : `${state === "expired" ? "Expired" : "Good until"} ${longDate(c.expiresOn)}`}
                    </span>
                  </span>
                  <span aria-hidden className="text-zinc-400">
                    ›
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {editing ? (
        <CertificateForm
          key={editing === "new" ? "new" : editing.id}
          existing={editing === "new" ? null : editing}
          taken={certificates.filter((c) => c !== editing).map((c) => c.kind)}
          onDone={() => setEditing(null)}
        />
      ) : (
        <button type="button" onClick={() => setEditing("new")} className={`${primary} self-start`}>
          + Add a certificate
        </button>
      )}
    </div>
  );
}

function CertificateForm({
  existing,
  taken,
  onDone,
}: {
  existing: Certificate | null;
  /** Kinds already in the list. */
  taken: string[];
  onDone: () => void;
}) {
  const kinds = CERTIFICATES.filter((c) => !taken.includes(c.key));
  const [kind, setKind] = useState(existing?.kind ?? kinds[0]?.key ?? OTHER);
  const [name, setName] = useState(existing?.name ?? "");
  const [earned, setEarned] = useState(existing?.earnedOn ?? "");
  const [expires, setExpires] = useState(existing?.expiresOn ?? "");
  // Follows the usual length until they type their own date.
  const [ownDate, setOwnDate] = useState(!!existing?.expiresOn);
  const { save, pending, alert } = useSave();
  function suggest(k: string, from: string) {
    if (!ownDate) setExpires(usualExpiry(k, from) ?? "");
  }
  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        save(
          () => saveCertificate(existing?.id ?? null, { kind, name, earnedOn: earned || null, expiresOn: expires || null }),
          onDone
        );
      }}
    >
      <label className="flex flex-col gap-1 text-sm font-medium">
        Certificate
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            suggest(e.target.value, earned);
          }}
          className={box}
        >
          {kinds.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
          <option value={OTHER}>Something else</option>
        </select>
      </label>
      {kind === OTHER && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={box} />
        </label>
      )}
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Earned
          <input
            type="date"
            value={earned}
            onChange={(e) => {
              setEarned(e.target.value);
              suggest(kind, e.target.value);
            }}
            className={`${box} w-44`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Runs out
          <input
            type="date"
            value={expires}
            onChange={(e) => {
              setExpires(e.target.value);
              setOwnDate(e.target.value !== "");
            }}
            className={`${box} w-44`}
          />
        </label>
      </div>
      <p className="text-sm text-zinc-500">Go by the date on your card. Leave &ldquo;Runs out&rdquo; empty if it never does.</p>
      {alert}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={pending} onClick={onDone} className={secondary}>
          Cancel
        </button>
        {existing && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Remove ${certificateName(existing)}?`)) save(() => deleteCertificate(existing.id), onDone);
            }}
            className={quiet}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
