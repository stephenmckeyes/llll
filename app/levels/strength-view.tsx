"use client";

// ---------------------------------------------------------------------------
// Strength → area → exercise → your sets, and muscular endurance, which comes
// from the same sets. Rules: lib/domain/strength.ts.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { deleteLift } from "@/app/actions/strength";
import type { Lifts } from "@/lib/domain/abilities";
import { abilityFor } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";
import {
  AREAS,
  LIFTS,
  TRAIN_STRENGTH,
  areaStanding,
  bodyWeightOn,
  enduranceMeaning,
  enduranceStanding,
  formatSet,
  liftMeaning,
  liftStanding,
  scoreSets,
  strength,
  strengthMeaning,
  type Area,
  type Lift,
  type LiftUnit,
  type ScoredSet,
} from "@/lib/domain/strength";
import { useDistanceUnit, writeDistanceUnit } from "@/lib/ui/distance-unit-client";

import { CoachLink } from "./coach-link";
import { primary, quiet, useSave } from "./health-shared";
import { LevelRow, SkillRow, ToNextLevel, abilityState, rowList } from "./level-row";
import { LogLiftModal } from "./log-lift-modal";

type Props = { lifts: Lifts; todayStr: string };

function useLiftUnit(): LiftUnit {
  return useDistanceUnit() === "mi" ? "lb" : "kg";
}

/** Add a lift, find a coach, and lb / kg. */
function LogBar({ lifts, todayStr, area, lift, levelKey }: Props & { area?: Area; lift?: Lift; levelKey: string }) {
  const unit = useLiftUnit();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setOpen(true)} className={primary}>
        + Log a lift
      </button>
      <CoachLink levelKey={levelKey} />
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

function Title({ emoji, name, covers }: { emoji?: string; name: string; covers?: string }) {
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">
        {emoji && <span aria-hidden>{emoji} </span>}
        {name}
      </h1>
      {covers && <p className="mt-1 text-sm text-zinc-500">{covers}</p>}
    </div>
  );
}

function SetList({ sets, unit, endurance }: { sets: ScoredSet[]; unit: LiftUnit; endurance?: boolean }) {
  const [all, setAll] = useState(false);
  const { save, pending, alert } = useSave();
  const value = (s: ScoredSet) => (endurance ? (s.endurance ?? 0) : s.level);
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
                {endurance ? `${s.lift.name}, ` : ""}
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

export function StrengthView({ lifts, todayStr, results }: Props & { results: LevelResult[] }) {
  const unit = useLiftUnit();
  const distUnit = useDistanceUnit();
  const ability = abilityFor("strength")!;
  const scored = scoreSets(lifts.sets, lifts.weights);
  const { standing, missing } = strength(scored, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <Title emoji={ability.emoji} name={ability.name} covers={ability.covers} />
      {standing ? (
        <>
          <ToNextLevel
            level={standing.level}
            exact={standing.exact}
            state={abilityState(standing)}
            meaning={(l) => strengthMeaning(l, unit)}
            train={ability.train}
          />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Set by your weakest of push, pull and legs: {standing.best.lift.name.toLowerCase()}.
          </p>
        </>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">To find your level:</span> log{" "}
          {missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0]}.
        </p>
      )}
      <LogBar lifts={lifts} todayStr={todayStr} levelKey={ability.key} />
      <ul className={rowList}>
        {AREAS.map((a) => {
          const s = areaStanding(scored, a.key, todayStr);
          return (
            <LevelRow
              key={a.key}
              href={`/levels/${a.key}`}
              name={a.name}
              detail={s ? `${s.best.lift.name}, ${formatSet(s.best.set, s.best.lift, unit)}` : "Nothing logged yet"}
              level={s?.level ?? null}
              state={s ? abilityState(s) : undefined}
            />
          );
        })}
        {ability.skills.map((k) => (
          <SkillRow key={k} skillKey={k} results={results} todayStr={todayStr} unit={distUnit} from={ability.key} />
        ))}
      </ul>
    </div>
  );
}

export function AreaView({ area, lifts, todayStr }: Props & { area: Area }) {
  const unit = useLiftUnit();
  const [more, setMore] = useState(false);
  const scored = scoreSets(lifts.sets, lifts.weights);
  const s = areaStanding(scored, area, todayStr);
  const here = LIFTS.filter((l) => l.main.includes(area)).map((l) => ({ l, s: liftStanding(scored, l.key, todayStr) }));
  const logged = here.filter((x) => x.s).sort((a, b) => b.s!.exact - a.s!.exact);
  const rest = here.filter((x) => !x.s);
  // The next level is described on a lift that measures this area.
  const by = logged[0]?.l ?? rest[0].l;
  const body = bodyWeightOn(lifts.weights, todayStr);
  const row = ({ l, s: own }: (typeof here)[number]) => (
    <LevelRow
      key={l.key}
      href={`/levels/${l.key}?from=${area}`}
      name={l.name}
      detail={own ? formatSet(own.best.set, l, unit) : "Not logged"}
      level={own?.level ?? null}
      state={own ? abilityState(own) : undefined}
    />
  );
  return (
    <div className="flex flex-col gap-5">
      <Title name={AREAS.find((a) => a.key === area)!.name} />
      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={(l) => `${by.name}, ${liftMeaning(by, l, unit, body)}`}
          train={TRAIN_STRENGTH}
        />
      )}
      {s?.state === "at_least" && s.best.lift.part.includes(area) && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Worked out from your {s.best.lift.name.toLowerCase()}, which only partly uses this area. One
          of the lifts below measures it.
        </p>
      )}
      <LogBar lifts={lifts} todayStr={todayStr} area={area} levelKey={area} />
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

export function LiftView({ lift, lifts, todayStr }: Props & { lift: Lift }) {
  const unit = useLiftUnit();
  const sets = scoreSets(lifts.sets, lifts.weights).filter((s) => s.lift.key === lift.key);
  const s = liftStanding(sets, lift.key, todayStr);
  const body = bodyWeightOn(lifts.weights, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <Title name={lift.name} covers={lift.main.map((a) => AREAS.find((x) => x.key === a)!.name).join(", ")} />
      {s && (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={(l) => liftMeaning(lift, l, unit, body)}
          train={TRAIN_STRENGTH}
        />
      )}
      {s?.state === "at_least" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {lift.load === "body" && body === null
            ? "Your body weight isn’t known, so this assumes a light one. Add it with your next set."
            : "Sets over 10 reps only show a minimum. A heavier set of 10 or fewer measures it."}
        </p>
      )}
      <LogBar lifts={lifts} todayStr={todayStr} lift={lift} levelKey={lift.key} />
      {sets.length > 0 && <SetList sets={sets} unit={unit} />}
    </div>
  );
}

export function EnduranceView({ lifts, todayStr, results }: Props & { results: LevelResult[] }) {
  const unit = useLiftUnit();
  const distUnit = useDistanceUnit();
  const ability = abilityFor("muscular")!;
  const scored = scoreSets(lifts.sets, lifts.weights);
  const s = enduranceStanding(scored, todayStr);
  return (
    <div className="flex flex-col gap-5">
      <Title emoji={ability.emoji} name={ability.name} covers={ability.covers} />
      {s ? (
        <ToNextLevel
          level={s.level}
          exact={s.exact}
          state={abilityState(s)}
          meaning={(l) => enduranceMeaning(l, unit)}
          train={ability.train}
        />
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">To find your level:</span> log a set
          of more than 10 reps, such as push-ups.
        </p>
      )}
      <LogBar lifts={lifts} todayStr={todayStr} levelKey={ability.key} />
      <ul className={rowList}>
        {ability.skills.map((k) => (
          <SkillRow key={k} skillKey={k} results={results} todayStr={todayStr} unit={distUnit} from={ability.key} />
        ))}
      </ul>
      {s && <SetList sets={scored.filter((x) => x.endurance !== null)} unit={unit} endurance />}
    </div>
  );
}
