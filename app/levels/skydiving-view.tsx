"use client";

// Skydiving: license, jumps and freefall time instead of a number, how far the
// next license is, and the log behind them. Days at a drop zone come from Adventures.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { deleteSkydives, logSkydives } from "@/app/actions/skydiving";
import {
  LICENSES,
  LICENSE_NEEDS,
  formatFreefall,
  formatJumps,
  skydiveRecord,
  type License,
  type Skydive,
} from "@/lib/domain/skydiving";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

import { Bar, PLAIN_BAR } from "./level-row";

const primaryBtn =
  "min-h-11 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const secondaryBtn =
  "min-h-11 rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const box =
  "min-h-11 w-28 rounded-md border border-zinc-300 bg-white px-3 text-base tabular-nums dark:border-zinc-700 dark:bg-zinc-900";

const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" });

export function SkydivingView({ log, todayStr }: { log: Skydive[]; todayStr: string }) {
  const router = useRouter();
  const [logging, setLogging] = useState(false);
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const me = skydiveRecord(log);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <span aria-hidden>🪂</span> Skydiving
        </h1>
        <p className="mt-1 text-sm text-zinc-500">Your license, jumps and time in freefall</p>
      </div>

      {me && (
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Stat label="License" value={me.license ?? "None yet"} />
          <Stat label="Jumps" value={me.jumps.toLocaleString("en-US")} />
          <Stat label="Freefall" value={me.freefallSec ? formatFreefall(me.freefallSec) : "–"} />
        </dl>
      )}
      {me?.next && <NextLicense next={me.next} jumps={me.jumps} freefallSec={me.freefallSec} />}

      <button type="button" onClick={() => setLogging(true)} className={`${primaryBtn} self-start`}>
        {me ? "+ Log jumps" : "+ Add what you have so far"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {log.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm">
          {(all ? log : log.slice(0, 5)).map((e) => (
            <li key={e.id} className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                <span className="block tabular-nums">
                  {[
                    e.license ? `${e.license} license` : null,
                    e.jumps ? formatJumps(e.jumps) : null,
                    e.freefallSec ? `${formatFreefall(e.freefallSec)} of freefall` : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                <span className="block break-words text-xs text-zinc-500">
                  {shortDate(e.date)}
                  {e.adventureId && (
                    <>
                      {" · "}
                      <Link href={`/adventures?open=${e.adventureId}`} className="underline underline-offset-2">
                        {e.place}
                      </Link>
                    </>
                  )}
                </span>
              </span>
              {!e.adventureId && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm("Remove this entry?")) return;
                    setError(null);
                    start(async () => {
                      const r = await deleteSkydives(e.id);
                      if ("error" in r) setError(r.error);
                      else router.refresh();
                    });
                  }}
                  className="-my-1 min-h-9 shrink-0 px-2 text-xs text-zinc-500 underline-offset-2 hover:underline"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {log.length > 5 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="min-h-9 self-start text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          {all ? "Show fewer" : `Show all ${log.length}`}
        </button>
      )}
      <Link href="/adventures?type=skydive" className="self-start text-sm underline underline-offset-2">
        Find a drop zone
      </Link>

      {logging && (
        <LogModal
          first={!me}
          todayStr={todayStr}
          current={me?.license ?? null}
          onClose={() => setLogging(false)}
          onSaved={() => {
            setLogging(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="font-display text-3xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function NextLicense({ next, jumps, freefallSec }: { next: License; jumps: number; freefallSec: number }) {
  const need = LICENSE_NEEDS[next];
  return (
    <section className="flex flex-col gap-3 text-sm">
      <h2 className="text-base font-semibold">Next: {next} license</h2>
      <div className="flex flex-col gap-1">
        <span className="tabular-nums">
          {jumps.toLocaleString("en-US")} of {need.jumps} jumps
        </span>
        <Bar share={jumps / need.jumps} color={PLAIN_BAR} />
      </div>
      {need.freefallSec > 0 && (
        <div className="flex flex-col gap-1">
          <span className="tabular-nums">
            {freefallSec ? formatFreefall(freefallSec) : "0 min"} of {formatFreefall(need.freefallSec)} of freefall
          </span>
          <Bar share={freefallSec / need.freefallSec} color={PLAIN_BAR} />
        </div>
      )}
      <p className="text-zinc-600 dark:text-zinc-400">
        These are the US minimums. Each license also has skill checks and a test, and other countries&rsquo; numbers
        differ.
      </p>
    </section>
  );
}

function LogModal({
  first,
  todayStr,
  current,
  onClose,
  onSaved,
}: {
  first: boolean;
  todayStr: string;
  current: License | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  useBodyScrollLock();
  const title = first ? "What you have so far" : "Log jumps";
  const [date, setDate] = useState(todayStr);
  const [jumps, setJumps] = useState(first ? "" : "1");
  const [min, setMin] = useState("");
  const [license, setLicense] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const higher = LICENSES.slice(current ? LICENSES.indexOf(current) + 1 : 0);

  function save() {
    const n = jumps.trim() === "" ? 0 : Number(jumps);
    const f = min.trim() === "" ? 0 : Math.round(Number(min) * 60);
    if (!Number.isInteger(n) || n < 0) return setError("Jumps must be a whole number.");
    if (!Number.isFinite(f) || f < 0) return setError("Check the freefall minutes.");
    setError(null);
    start(async () => {
      const r = await logSkydives({ date, jumps: n, freefallSec: f, license: (license || null) as License | null });
      if ("error" in r) setError(r.error);
      else onSaved();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex flex-col gap-1">
            Jumps
            <input value={jumps} onChange={(e) => setJumps(e.target.value)} inputMode="numeric" className={box} />
          </label>
          <label className="flex flex-col gap-1">
            Freefall, minutes
            <input value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" className={box} />
          </label>
          {higher.length > 0 && (
            <label className="flex flex-col gap-1">
              {first ? "License" : "New license"}
              <select value={license} onChange={(e) => setLicense(e.target.value)} className={box}>
                <option value="">None</option>
                {higher.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1">
            Date
            <input
              type="date"
              value={date}
              max={todayStr}
              onChange={(e) => setDate(e.target.value)}
              className={`${box} !w-40`}
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving} className={primaryBtn}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
