"use client";

// What an adventure takes, next to what the viewer has: gear, certificates and
// the small things to bring. Ticking gear here adds it to theirs, so the list
// fills in while browsing.

import Link from "next/link";
import { useState, useTransition } from "react";

import { setGear } from "@/app/actions/kit";
import type { Adventure } from "@/lib/domain/adventures";
import { canTick, certificateName, gearFor, gearName, hasGear, holds, missingGear, type Certificate } from "@/lib/domain/kit";

const link = "tap shrink-0 text-xs font-medium underline underline-offset-2 disabled:opacity-50";

/** Certificates the viewer doesn't hold, or that ran out. */
export const lackingCertificates = (a: Adventure, mine: Certificate[], todayStr: string): string[] =>
  a.certificates.filter((k) => holds(k, mine, todayStr) !== "yes");

export function NeedsSection({
  adventure: a,
  gear,
  certificates,
  todayStr,
}: {
  adventure: Adventure;
  gear: string[];
  certificates: Certificate[];
  todayStr: string;
}) {
  const [added, setAdded] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  const needs = gearFor(a);
  if (needs.length + a.certificates.length + a.equipment.length === 0) return null;
  const mine = [...gear, ...added];
  function tick(key: string) {
    setAdded((xs) => [...xs, key]);
    setFailed(false);
    start(async () => {
      const r = await setGear(key, true).catch(() => ({ error: "" }));
      if ("error" in r) {
        setAdded((xs) => xs.filter((x) => x !== key));
        setFailed(true);
      }
    });
  }
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs text-zinc-500">What you need</h3>
      <ul className="flex flex-col">
        {needs.map((k) => {
          const have = hasGear(k, mine);
          return (
            <Need key={k} name={gearName(k)} have={have}>
              {canTick(k) ? (
                <button type="button" onClick={() => tick(k)} aria-label={`I have this: ${gearName(k)}`} className={link}>
                  I have this
                </button>
              ) : (
                <Link href="/adventures/gear" className={link}>
                  Add yours
                </Link>
              )}
            </Need>
          );
        })}
        {a.certificates.map((k) => {
          const state = holds(k, certificates, todayStr);
          return (
            <Need key={k} name={certificateName({ kind: k })} have={state === "yes"}>
              <Link href="/levels/certificates" className={link}>
                {state === "expired" ? "Yours expired" : "I have this"}
              </Link>
            </Need>
          );
        })}
      </ul>
      {failed && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          Couldn&rsquo;t save that. Try again.
        </p>
      )}
      {a.equipment.length > 0 && (
        <p>
          <span className="text-zinc-500">Also bring:</span> {a.equipment.join(", ")}
        </p>
      )}
    </section>
  );
}

function Need({ name, have, children }: { name: string; have: boolean; children: React.ReactNode }) {
  return (
    <li className="flex min-h-8 items-center gap-2">
      <span aria-hidden className={`w-4 shrink-0 text-center ${have ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400"}`}>
        {have ? "✓" : "○"}
      </span>
      <span className="min-w-0 flex-1">
        {name}
        {have && <span className="sr-only"> (you have it)</span>}
      </span>
      {!have && children}
    </li>
  );
}

/** One line on a card. Until someone says what they own, it only lists the gear. */
export function NeedsLine({
  adventure: a,
  gear,
  certificates,
  todayStr,
}: {
  adventure: Adventure;
  gear: string[];
  certificates: Certificate[];
  todayStr: string;
}) {
  const needs = gearFor(a);
  if (needs.length + a.certificates.length === 0) return null;
  const line = "truncate text-xs text-zinc-600 dark:text-zinc-400";
  if (gear.length + certificates.length === 0) {
    const all = [...needs.map(gearName), ...a.certificates.map((kind) => certificateName({ kind }))];
    return <span className={line}>🎒 {all.join(", ")}</span>;
  }
  const missing = [
    ...missingGear(needs, gear).map(gearName),
    ...lackingCertificates(a, certificates, todayStr).map((kind) => certificateName({ kind })),
  ];
  return (
    <span className={line}>
      {missing.length ? `🎒 You still need: ${missing.join(", ")}` : "🎒 ✓ You have the gear"}
    </span>
  );
}
