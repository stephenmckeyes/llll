"use client";

// ---------------------------------------------------------------------------
// Strength, power and muscular endurance: three readings of the same sets, on the same
// areas and exercises. Each opens an area, then an exercise, then your sets, and every
// one of those can be read all three ways. Rules: lib/domain/strength.ts.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { deleteLift } from "@/app/actions/strength";
import type { Lifts } from "@/lib/domain/abilities";
import { abilityFor, abilityMeaning, powerStanding } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";
import {
  AREAS,
  LIFTS,
  QUALITIES,
  areaStanding,
  bodyWeightOn,
  enduranceMeaning,
  formatSet,
  liftMeaning,
  liftStanding,
  says,
  scoreSets,
  strength,
  strengthMeaning,
  type Area,
  type Lift,
  type LiftStanding,
  type LiftUnit,
  type Quality,
  type ScoredSet,
} from "@/lib/domain/strength";
import { useDistanceUnit, writeDistanceUnit } from "@/lib/ui/distance-unit-client";

import { LevelTitle } from "./coach-link";
import { primary, quiet, useSave } from "./health-shared";
import { LevelRow, SkillRow, ToNextLevel, abilityState, rowList } from "./level-row";
import { LogLiftModal } from "./log-lift-modal";

type Props = { lifts: Lifts; todayStr: string };

function useLiftUnit(): LiftUnit {
  return useDistanceUnit() === "mi" ? "lb" : "kg";
}

/** Add a lift, and lb / kg. */
function LogBar({ lifts, todayStr, area, lift }: Props & { area?: Area; lift?: Lift }) {
  const unit = useLiftUnit();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setOpen(true)} className={primary}>
        + Log a lift
      </button>
      <button
        type="button"
        onClick={() => writeDistanceUnit(unit === "lb" ? "km" : "mi")}
        className={`${quiet} ml-auto text-xs`}
      >
        {unit === "lb" ? "lb → kg" : "kg → lb"}
      </button>
      {open && (
        <LogLiftModal
          area={area}
          lift={lift}
          unit={unit}
          weights={lifts.weights}
          todayStr={todayStr}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** The same sets read as strength, power or endurance. */
function Readings({ of, quality, onChange }: { of: (q: Quality) => LiftStanding | null; quality: Quality; onChange: (q: Quality) => void }) {
  return (
    <div role="group" aria-label="Read as" className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-200 p-1 dark:border-zinc-800">
      {(Object.keys(QUALITIES) as Quality[]).map((q) => {
        const s = of(q);
        const on = q === quality;
        return (
          <button
            key={q}
            type="button"
            aria-pressed={on}
            onClick={() => {
              onChange(q);
              // So a reload, or coming back from an exercise, shows the same one.
              const url = new URL(window.location.href);
              url.searchParams.set("as", q);
              window.history.replaceState(null, "", url);
            }}
            className={`flex min-h-14 flex-col items-center justify-center rounded-lg text-xs ${
              on ? "bg-emerald-700 text-white dark:bg-emerald-500 dark:text-zinc-950" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            <span className="font-display text-xl font-bold leading-tight tabular-nums">
              {s ? `${s.level}${s.state === "at_least" ? "+" : ""}` : "–"}
            </span>
            {QUALITIES[q].short}
          </button>
        );
      })}
    </div>
  );
}

/** What the next level takes, on one lift. */
const nextOn = (l: Lift, q: Quality, unit: LiftUnit, body: number | null) => (level: number) =>
  q === "muscular" ? enduranceMeaning(level, unit, l, body) : liftMeaning(l, level, unit, body, q === "power" ? 3 : 5);

function SetList({ sets, unit, quality }: { sets: ScoredSet[]; unit: LiftUnit; quality: Quality }) {
  const [all, setAll] = useState(false);
  const { save, pending, alert } = useSave();
  const value = (s: ScoredSet) => says(s, quality)?.level ?? 0;
  const sorted = [...sets].sort((a, b) => value(b) - value(a) || b.set.date.localeCompare(a.set.date));
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col gap-2">
        {(all ? sorted : sorted.slice(0, 5)).map((s) => (
          <li key={s.set.id} className="flex items-start gap-3">
            <span className="w-7 shrink-0 text-right font-semibold tabular-nums">
              {Math.floor(value(s) + 1e-6)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block tabular-nums">
                {formatSet(s.set, s.lift, unit)}
              </span>
              <span className="block break-words text-xs text-zinc-500">
                {new Date(`${s.set.date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}
                {s.set.label ? ` · ${s.set.label}` : ""}
              </span>
            </span>
            {s.set.source === "manual" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (window.confirm("Remove this lift?")) save(() => deleteLift(s.set.id));
                }}
                className="-my-1 min-h-9 shrink-0 px-2 text-xs text-zinc-500 underline-offset-2 hover:underline"
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {sorted.length > 5 && (
        <button type="button" onClick={() => setAll((v) => !v)} className={`${quiet} self-start text-xs`}>
          {all ? "Show fewer" : `Show all ${sorted.length}`}
        </button>
      )}
      {alert}
    </div>
  );
}

/** The page of one of the three: its level, the seven areas, and the sports that draw on it. */
export function StrengthView({ quality, lifts, todayStr, results }: Props & { quality: Quality; results: LevelResult[] }) {
  const unit = useLiftUnit();
  const distUnit = useDistanceUnit();
  const ability = abilityFor(quality)!;
  const scored = scoreSets(lifts.sets, lifts.weights);
  const grouped = quality === "power" ? null : strength(scored, todayStr, quality);
  const standing = grouped ? grouped.standing : powerStanding(results, scored, todayStr);
  const by = standing?.best;
  const missing = grouped?.missing ?? [];
  return (
    <div className="flex flex-col gap-5">
      <LevelTitle levelKey={ability.key} emoji={ability.emoji} name={ability.name}>
        {ability.covers}
      </LevelTitle>
      {standing ? (
        <>
          <ToNextLevel
            level={standing.level}
            exact={standing.exact}
            state={abilityState(standing)}
            meaning={(l) =>
              quality === "strength" ? strengthMeaning(l, unit) : quality === "muscular" ? enduranceMeaning(l, unit) : abilityMeaning("power", l, distUnit)
            }
            train={ability.train}
          />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {quality === "power"
              ? by
                ? `Your best so far, from your ${by.lift.name.toLowerCase()}. `
                : "Your best so far, from a sprint. "
              : `Set by your weakest of push, pull and legs: ${by!.lift.name.toLowerCase()}. `}
            {QUALITIES[quality].counts}
          </p>
        </>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">To find your level:</span>{" "}
          {quality === "power"
            ? "log a sprint of up to 200 m, or a lift."
            : `log ${missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0]}.`}{" "}
          {QUALITIES[quality].counts}
        </p>
      )}
      <LogBar lifts={lifts} todayStr={todayStr} />
      <ul className={rowList}>
        {quality === "power" &&
          ability.skills.map((k) => (
            <SkillRow key={k} skillKey={k} results={results} todayStr={todayStr} unit={distUnit} from={ability.key} />
          ))}
        {AREAS.map((a) => {
          const s = areaStanding(scored, a.key, todayStr, quality);
          return (
            <LevelRow
              key={a.key}
              href={`/levels/${a.key}?as=${quality}`}
              name={a.name}
              detail={s ? `${s.best.lift.name}, ${formatSet(s.best.set, s.best.lift, unit)}` : "Nothing logged yet"}
              level={s?.level ?? null}
              state={s ? abilityState(s) : undefined}
            />
          );
        })}
        {quality !== "power" &&
          ability.skills.map((k) => (
            <SkillRow key={k} skillKey={k} results={results} todayStr={todayStr} unit={distUnit} from={ability.key} />
          ))}
      </ul>
    </div>
  );
}

export function AreaView({ area, quality: opened, lifts, todayStr }: Props & { area: Area; quality: Quality }) {
  const [quality, setQuality] = useState(opened);
  const unit = useLiftUnit();
  const [more, setMore] = useState(false);
  const scored = scoreSets(lifts.sets, lifts.weights);
  const s = areaStanding(scored, area, todayStr, quality);
  const here = LIFTS.filter((l) => l.main.includes(area)).map((l) => ({ l, s: liftStanding(scored, l.key, todayStr, quality) }));
  const logged = here.filter((x) => x.s).sort((a, b) => b.s!.exact - a.s!.exact);
  const rest = here.filter((x) => !x.s);
  // The next level is described on a lift that measures this area.
  const by = logged[0]?.l ?? rest[0].l;
  const body = bodyWeightOn(lifts.weights, todayStr);
  const row = ({ l, s: own }: (typeof here)[number]) => (
    <LevelRow
      key={l.key}
      href={`/levels/${l.key}?from=${area}&as=${quality}`}
      name={l.name}
      detail={own ? formatSet(own.best.set, l, unit) : "Not logged"}
      level={own?.level ?? null}
      state={own ? abilityState(own) : undefined}
    />
  );
  return (
    <div className="flex flex-col gap-5">
      <LevelTitle levelKey={area} name={AREAS.find((a) => a.key === area)!.name} />
      <Readings of={(q) => areaStanding(scored, area, todayStr, q)} quality={quality} onChange={setQuality} />
      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={(l) => `${by.name}, ${nextOn(by, quality, unit, body)(l)}`}
          train={QUALITIES[quality].train}
        />
      )}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{QUALITIES[quality].counts}</p>
      {s?.state === "at_least" && s.best.lift.part.includes(area) && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Worked out from your {s.best.lift.name.toLowerCase()}, which only partly uses this area. One
          of the lifts below measures it.
        </p>
      )}
      <LogBar lifts={lifts} todayStr={todayStr} area={area} />
      {logged.length > 0 && <ul className={rowList}>{logged.map(row)}</ul>}
      {(more || logged.length === 0) && rest.length > 0 && <ul className={rowList}>{rest.map(row)}</ul>}
      {logged.length > 0 && rest.length > 0 && (
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
          className={`${quiet} self-start`}
        >
          {more ? "Show fewer" : `${rest.length} more exercises`}
        </button>
      )}
    </div>
  );
}

export function LiftView({ lift, quality: opened, lifts, todayStr }: Props & { lift: Lift; quality: Quality }) {
  const [quality, setQuality] = useState(opened);
  const unit = useLiftUnit();
  const sets = scoreSets(lifts.sets, lifts.weights).filter((s) => s.lift.key === lift.key);
  const s = liftStanding(sets, lift.key, todayStr, quality);
  const body = bodyWeightOn(lifts.weights, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <LevelTitle levelKey={lift.key} name={lift.name}>
        {lift.main.map((a) => AREAS.find((x) => x.key === a)!.name).join(", ")}
      </LevelTitle>
      <Readings of={(q) => liftStanding(sets, lift.key, todayStr, q)} quality={quality} onChange={setQuality} />
      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={nextOn(lift, quality, unit, body)}
          train={QUALITIES[quality].train}
        />
      )}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {lift.load === "body" && body === null
          ? "Your body weight isn’t known, so this assumes a light one. Add it with your next set."
          : QUALITIES[quality].counts}
      </p>
      <LogBar lifts={lifts} todayStr={todayStr} lift={lift} />
      {sets.length > 0 && <SetList sets={sets.filter((x) => says(x, quality))} unit={unit} quality={quality} />}
    </div>
  );
}
