"use client";

// ---------------------------------------------------------------------------
// SkillView — the bottom of the Levels tree: one skill's level, the next one,
// and the results that prove it. Logging for that skill happens here.
// ---------------------------------------------------------------------------

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { deleteLevelResult, logClimb, logLevelResult } from "@/app/actions/levels";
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
  GRADES,
  SPORTS,
  heldBackByPace,
  levelMeaning,
  skillFor,
  standing,
  type LevelResult,
  type SkillKey,
  type SkillStanding,
} from "@/lib/domain/levels";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { useDistanceUnit, writeDistanceUnit } from "@/lib/ui/distance-unit-client";

import { CoachLink } from "./coach-link";
import { ToNextLevel, skillState } from "./level-row";

const primaryBtn =
  "min-h-11 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const secondaryBtn =
  "min-h-11 rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

const START_CHOICES: Array<[miles: number, feet: number]> = [
  [2, 0],
  [4, 500],
  [8, 2000],
  [12, 3500],
  [18, 5000],
];

const LOG: Record<keyof typeof SPORTS, string> = {
  run: "Log a run",
  hike: "Log a hike",
  bike: "Log a ride",
  swim: "Log a swim",
  ski: "Log a ski",
  climb: "Log a climb",
};

const shortDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" });

export function SkillView({
  skillKey,
  results,
  todayStr,
}: {
  skillKey: SkillKey;
  results: LevelResult[];
  todayStr: string;
}) {
  const router = useRouter();
  const unit = useDistanceUnit();
  const weight = unit === "mi" ? ("lb" as const) : ("kg" as const);
  const [logging, setLogging] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const skill = skillFor(skillKey);
  const kind = skill.sport;
  const s = standing(results, skillKey, todayStr);

  function run(fn: () => Promise<{ ok: true } | { error: string }>) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if ("error" in r) setError(r.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <span aria-hidden>{SPORTS[skill.sport].emoji}</span> {skill.name}
        </h1>
        <p className="mt-1 text-sm text-zinc-500">{skill.covers}</p>
      </div>

      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={skillState(s)}
          bar={SPORTS[skill.sport].bar}
          meaning={(l) => levelMeaning(skillKey, l, unit)}
          train={skill.train}
        />
      )}
      {skill.note && <p className="text-sm text-zinc-600 dark:text-zinc-400">{skill.note}</p>}

      {!s && skillKey === "hiking" && (
        <section className="flex flex-col gap-2 rounded-md border border-zinc-300 p-4 dark:border-zinc-700">
          <h2 className="font-medium">What&rsquo;s your biggest hike or walk in the last year?</h2>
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
        </section>
      )}
      {!s && skillKey !== "hiking" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">To find your level:</span> {skill.find}
        </p>
      )}

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setLogging(true)} className={primaryBtn}>
          + {LOG[kind]}
        </button>
        <CoachLink levelKey={skillKey} />
        {kind !== "climb" && (
          <button
            type="button"
            onClick={() => writeDistanceUnit(unit === "km" ? "mi" : "km")}
            className="ml-auto min-h-11 text-xs text-zinc-500 underline-offset-2 hover:underline"
          >
            {kind === "swim" ? (unit === "km" ? "m → yd" : "yd → m") : unit === "km" ? "km → mi" : "mi → km"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {s && (
        <Results
          skillKey={skillKey}
          s={s}
          unit={unit}
          weight={weight}
          pending={pending}
          onRemove={(id) => {
            if (window.confirm("Remove this result?")) run(() => deleteLevelResult(id));
          }}
        />
      )}

      {logging && (
        <LogModal
          kind={kind}
          unit={unit}
          weight={weight}
          todayStr={todayStr}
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

function Results({
  skillKey,
  s,
  unit,
  weight,
  pending,
  onRemove,
}: {
  skillKey: SkillKey;
  s: SkillStanding;
  unit: DistUnit;
  weight: "kg" | "lb";
  pending: boolean;
  onRemove: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const bySize = skillKey === "hiking" || skillKey === "cycling";
  const held = bySize ? heldBackByPace(s.from, skillKey) : null;
  const shown = all ? s.scored : s.scored.slice(0, 5);
  return (
    <div className="flex flex-col gap-3 text-sm">
      {s.state === "old" && (
        <p className="text-zinc-600 dark:text-zinc-400">
          Your last result is over a year old. A new one makes this level current.
        </p>
      )}
      {bySize && s.state !== "old" && !s.from.timeSec && (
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
                {r.kind === "climb"
                  ? r.grade
                  : r.estimated
                    ? `About ${formatDist(r.distanceM, unit)}`
                    : formatCardio(r, unit, weight, r.kind)}
              </span>
              <span className="block break-words text-xs text-zinc-500">
                {r.kind !== "climb" && r.estimated ? "Your starting answer" : shortDate(r.date)}
                {r.kind === "climb" && r.estimated ? " · In a gym" : ""}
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
  kind,
  unit,
  weight,
  todayStr,
  onClose,
  onSaved,
}: {
  kind: CardioType | "climb";
  unit: DistUnit;
  weight: "kg" | "lb";
  todayStr: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  useBodyScrollLock();
  const title = LOG[kind];
  const [date, setDate] = useState(todayStr);
  const [draft, setDraft] = useState<CardioDraft>(BLANK_CARDIO);
  const [grade, setGrade] = useState("");
  const [gym, setGym] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function save() {
    const c = kind === "climb" ? null : draftToCardio(draft, unit, weight, kind);
    if (c && !c.distanceM) return setError("Add a distance.");
    if (!c && !grade) return setError("Pick a grade.");
    setError(null);
    startSaving(async () => {
      const r = c ? await logLevelResult({ kind, date, ...c, estimated: false }) : await logClimb({ kind, date, grade, gym });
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
        {kind === "climb" ? (
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <select
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              aria-label="Grade"
              className="min-h-11 rounded-md border border-zinc-300 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">Grade</option>
              {GRADES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={gym} onChange={(e) => setGym(e.target.checked)} className="h-5 w-5" />
              In a gym
            </label>
          </div>
        ) : (
          <CardioFields type={kind} value={draft} onChange={setDraft} distUnit={unit} weightUnit={weight} />
        )}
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
