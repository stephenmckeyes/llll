"use client";

// ---------------------------------------------------------------------------
// LevelsView — each skill's level, what it means, the next level's target and
// the results behind it. New people answer one question to get started.
// ---------------------------------------------------------------------------

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";

import { deleteLevelResult, logLevelResult } from "@/app/actions/levels";
import { CardioFields } from "@/app/_components/cardio-fields";
import {
  BLANK_CARDIO,
  draftToCardio,
  formatCardio,
  formatClimb,
  formatClock,
  formatDist,
  M_PER_FT,
  M_PER_MI,
  type CardioDraft,
  type CardioType,
  type DistUnit,
} from "@/lib/domain/cardio";
import {
  SKILLS,
  heldBackByPace,
  levelMeaning,
  standing,
  type LevelResult,
  type SkillKey,
  type SkillStanding,
} from "@/lib/domain/levels";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { useDistanceUnit, writeDistanceUnit } from "@/lib/ui/distance-unit-client";

const primaryBtn =
  "min-h-11 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const secondaryBtn =
  "min-h-11 rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

const SKIP_KEY = "mission-levels-start-skipped";
const SKIP_EVENT = "mission-levels-start-skipped-changed";
const readSkipped = () => {
  try {
    return localStorage.getItem(SKIP_KEY) === "1";
  } catch {
    return false;
  }
};
function subscribeSkipped(cb: () => void) {
  window.addEventListener(SKIP_EVENT, cb);
  return () => window.removeEventListener(SKIP_EVENT, cb);
}

const START_CHOICES: Array<[miles: number, feet: number]> = [
  [2, 0],
  [4, 500],
  [8, 2000],
  [12, 3500],
  [18, 5000],
];

const shortDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" });

export function LevelsView({ results, todayStr }: { results: LevelResult[]; todayStr: string }) {
  const router = useRouter();
  const unit = useDistanceUnit();
  const weight = unit === "mi" ? ("lb" as const) : ("kg" as const);
  const skipped = useSyncExternalStore(subscribeSkipped, readSkipped, () => true);
  const [logging, setLogging] = useState<CardioType | null>(null);
  const [openKey, setOpenKey] = useState<SkillKey | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<{ ok: true } | { error: string }>) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {results.length === 0 && !skipped && (
        <section className="flex flex-col gap-3 rounded-md border border-zinc-300 p-4 dark:border-zinc-700">
          <h2 className="font-medium">What&rsquo;s your biggest hike or walk in the last year?</h2>
          <div className="flex flex-col gap-2">
            {START_CHOICES.map(([mi, ft]) => (
              <button
                key={mi}
                type="button"
                disabled={pending}
                onClick={() =>
                  run(() =>
                    logLevelResult({
                      kind: "hike",
                      date: todayStr,
                      distanceM: mi * M_PER_MI,
                      timeSec: null,
                      climbM: ft * M_PER_FT,
                      packKg: null,
                      estimated: true,
                    })
                  )
                }
                className={`${secondaryBtn} text-left`}
              >
                About {unit === "mi" ? `${mi} mi` : `${Math.round((mi * M_PER_MI) / 1000)} km`},{" "}
                {ft === 0
                  ? "mostly flat"
                  : `${unit === "mi" ? formatClimb(ft * M_PER_FT, "mi") : `${Math.round((ft * M_PER_FT) / 50) * 50} m`} up`}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setLogging("hike")} className={secondaryBtn}>
              Enter it exactly
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem(SKIP_KEY, "1");
                } catch {}
                window.dispatchEvent(new Event(SKIP_EVENT));
              }}
              className="min-h-11 px-3 text-sm text-zinc-500 underline-offset-2 hover:underline"
            >
              Skip
            </button>
          </div>
        </section>
      )}

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setLogging("run")} className={primaryBtn}>
          + Log a run or hike
        </button>
        <button
          type="button"
          onClick={() => writeDistanceUnit(unit === "km" ? "mi" : "km")}
          className="ml-auto min-h-11 text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          {unit === "km" ? "km → mi" : "mi → km"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {SKILLS.map((skill) => {
          const s = standing(results, skill.key, todayStr);
          const open = openKey === skill.key;
          return (
            <li key={skill.key}>
              <button
                type="button"
                onClick={() => setOpenKey(open ? null : skill.key)}
                aria-expanded={open}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{skill.name}</span>
                  <span className="block text-sm text-zinc-500">
                    {s ? levelMeaning(skill.key, Math.max(1, s.level), unit) : skill.covers}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-2xl font-semibold tabular-nums">{s ? s.level : "–"}</span>
                  {s && (
                    <span className="block text-xs text-zinc-500">
                      {s.state === "proven"
                        ? "Proven"
                        : s.state === "estimated"
                          ? "Estimated"
                          : `Proven ${s.from.date.slice(0, 4)}`}
                    </span>
                  )}
                </span>
              </button>
              {open && (
                <SkillPanel
                  skillKey={skill.key}
                  covers={skill.covers}
                  s={s}
                  unit={unit}
                  weight={weight}
                  pending={pending}
                  onRemove={(id) => {
                    if (window.confirm("Remove this result?")) run(() => deleteLevelResult(id));
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>

      {logging && (
        <LogModal
          initialKind={logging}
          unit={unit}
          weight={weight}
          todayStr={todayStr}
          onClose={() => setLogging(null)}
          onSaved={() => {
            setLogging(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function SkillPanel({
  skillKey,
  covers,
  s,
  unit,
  weight,
  pending,
  onRemove,
}: {
  skillKey: SkillKey;
  covers: string;
  s: SkillStanding | null;
  unit: DistUnit;
  weight: "kg" | "lb";
  pending: boolean;
  onRemove: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  if (!s) {
    return (
      <div className="px-4 pb-4 text-sm text-zinc-600 dark:text-zinc-400">
        {skillKey === "hiking"
          ? "Log a hike, walk or run to get a level."
          : `No timed run yet. Level 25 is a ${levelMeaning(skillKey, 25, unit)}.`}
      </div>
    );
  }
  const held = skillKey === "hiking" ? heldBackByPace(s.from) : null;
  const shown = all ? s.scored : s.scored.slice(0, 5);
  return (
    <div className="flex flex-col gap-3 px-4 pb-4 text-sm">
      <p className="text-zinc-500">{covers}</p>
      {s.level < 99 && (
        <p>
          <span className="font-medium">Level {s.level + 1}:</span>{" "}
          {levelMeaning(skillKey, s.level + 1, unit)}
        </p>
      )}
      {s.state === "old" && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Your last result is over a year old. A new one makes this level current.
        </p>
      )}
      {skillKey === "hiking" && s.state !== "old" && !s.from.timeSec && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Pace unknown: your best day has no time.
        </p>
      )}
      {held && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Pace held your best day back. In {formatClock(held.underSec)} it would have been level{" "}
          {held.level}.
        </p>
      )}
      {s.pastBest && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Past best: {Math.floor(s.pastBest.level)}, {shortDate(s.pastBest.result.date)}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {shown.map(({ result: r, level }) => (
          <li key={`${r.source}:${r.id}`} className="flex items-start gap-3">
            <span className="w-7 shrink-0 text-right font-semibold tabular-nums">
              {Math.floor(level + 1e-6)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block tabular-nums">
                {r.estimated
                  ? `About ${formatDist(r.distanceM, unit)}`
                  : formatCardio(r, unit, weight)}
              </span>
              <span className="block break-words text-xs text-zinc-500">
                {r.estimated ? "Your starting answer" : shortDate(r.date)}
                {r.label ? ` · ${r.label}` : ""}
              </span>
            </span>
            {r.source === "manual" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => onRemove(r.id)}
                className="-my-1 min-h-9 shrink-0 px-2 text-xs text-zinc-500 underline-offset-2 hover:underline"
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {s.scored.length > 5 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="min-h-9 self-start text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          {all ? "Show fewer" : `Show all ${s.scored.length}`}
        </button>
      )}
    </div>
  );
}

function LogModal({
  initialKind,
  unit,
  weight,
  todayStr,
  onClose,
  onSaved,
}: {
  initialKind: CardioType;
  unit: DistUnit;
  weight: "kg" | "lb";
  todayStr: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  useBodyScrollLock();
  const [kind, setKind] = useState<CardioType>(initialKind);
  const [date, setDate] = useState(todayStr);
  const [draft, setDraft] = useState<CardioDraft>(BLANK_CARDIO);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function save() {
    const c = draftToCardio(draft, unit, weight);
    if (!c.distanceM) return setError("Add a distance.");
    setError(null);
    startSaving(async () => {
      const r = await logLevelResult({ kind, date, ...c, estimated: false });
      if ("error" in r) setError(r.error);
      else onSaved();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Log a run or hike"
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
        <h2 className="text-lg font-semibold">Log a run or hike</h2>
        <div className="flex gap-1">
          {(["run", "hike"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-11 flex-1 rounded-md border text-sm font-medium ${
                kind === k
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              {k === "run" ? "Run" : "Hike / walk"}
            </button>
          ))}
        </div>
        <CardioFields
          type={kind}
          value={draft}
          onChange={setDraft}
          distUnit={unit}
          weightUnit={weight}
        />
        <input
          type="date"
          value={date}
          max={todayStr}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Date"
          className="w-44 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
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
