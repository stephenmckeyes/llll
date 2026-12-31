// Shared pieces of the Levels pages: a tappable row, and the current level with
// the way to the next one.

import { PendingLink } from "@/app/_components/pending-link";
import type { AbilityStanding } from "@/lib/domain/abilities";
import { SPORTS, levelMeaning, skillFor, standing, type LevelResult, type SkillKey, type SkillStanding } from "@/lib/domain/levels";
import type { DistUnit } from "@/lib/domain/cardio";

import { Ridge } from "./ridge";

export const skillState = (s: SkillStanding): string =>
  s.state === "proven"
    ? "Proven"
    : s.state === "estimated"
      ? "Estimated"
      : `Proven ${s.from.date.slice(0, 4)}`;

export const abilityState = (s: AbilityStanding): string =>
  ({ measured: "Proven", at_least: "At least", estimated: "Estimated", old: `Proven ${s.from.date.slice(0, 4)}` })[
    s.state
  ];

export const PLAIN_BAR = "bg-zinc-900 dark:bg-zinc-100";

export function Bar({ share, color }: { share: number; color: string }) {
  return (
    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
      <span
        className={`block h-full rounded-full transition-[width] duration-1000 motion-reduce:transition-none ${color}`}
        // Whole percents: the browser shortens long decimals, which React reports.
        style={{ width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` }}
      />
    </span>
  );
}

/** How far along, with a flag where it needs to be. */
export function Track({ share, mark }: { share: number; mark: number }) {
  const at = Math.round(Math.min(1, Math.max(0, mark)) * 100);
  return (
    <span aria-hidden className="relative block pt-3">
      <Bar share={share} color={share >= mark ? "bg-emerald-600 dark:bg-emerald-500" : PLAIN_BAR} />
      {/* The pole stands on the track, the flag above it. */}
      <svg viewBox="0 0 10 18" className="absolute bottom-0 h-[18px] w-2.5 text-emerald-700 dark:text-emerald-400" style={{ left: `min(${at}%, calc(100% - 10px))` }}>
        <path d="M1 0v18" stroke="currentColor" strokeWidth="2" />
        <path d="M2 0l8 4-8 4z" fill="currentColor" />
      </svg>
    </span>
  );
}

export const rowList =
  "flex flex-col divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950";

/** Name, one line of detail and a chevron; `side` is the level, `extra` a strip below. */
export function Row({
  href,
  emoji,
  name,
  detail,
  badge,
  edge,
  side,
  extra,
}: {
  href: string;
  emoji?: string;
  name: string;
  detail: string;
  badge?: string;
  /** Border color marking the sport. */
  edge?: string;
  side?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <li>
      <PendingLink
        href={href}
        className={`flex w-full items-center gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900 ${
          edge ? `border-l-4 ${edge}` : ""
        }`}
      >
        {emoji && (
          <span aria-hidden className="w-7 shrink-0 text-center text-2xl">
            {emoji}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium">{name}</span>
            {badge && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                {badge}
              </span>
            )}
          </span>
          <span className="block text-sm text-zinc-500">{detail}</span>
          {extra && <span className="mt-2 block">{extra}</span>}
        </span>
        {side}
        <span aria-hidden className="shrink-0 text-zinc-400">
          ›
        </span>
      </PendingLink>
    </li>
  );
}

export function LevelRow({
  level,
  state,
  bar = PLAIN_BAR,
  ...row
}: Omit<Parameters<typeof Row>[0], "side" | "extra"> & {
  level: number | null;
  state?: string;
  bar?: string;
}) {
  return (
    <Row
      {...row}
      extra={level !== null ? <Bar share={level / 99} color={bar} /> : undefined}
      side={
        <span className="w-16 shrink-0 text-right">
          <span className="font-display block text-2xl font-bold tabular-nums">{level ?? "–"}</span>
          {level !== null && state && <span className="block text-xs text-zinc-500">{state}</span>}
        </span>
      }
    />
  );
}

export function SkillRow({
  skillKey,
  results,
  todayStr,
  unit,
  from,
}: {
  skillKey: SkillKey;
  results: LevelResult[];
  todayStr: string;
  unit: DistUnit;
  /** The ability it was opened from, for the way back. */
  from?: string;
}) {
  const skill = skillFor(skillKey);
  const sport = SPORTS[skill.sport];
  const s = standing(results, skillKey, todayStr);
  return (
    <LevelRow
      href={`/levels/${skillKey}${from ? `?from=${from}` : ""}`}
      emoji={sport.emoji}
      edge={sport.edge}
      bar={sport.bar}
      name={skill.name}
      detail={s ? levelMeaning(skillKey, Math.max(1, s.level), unit) : skill.covers}
      level={s?.level ?? null}
      state={s ? skillState(s) : undefined}
    />
  );
}

/** Where you are, where the next level is, and the work that gets you there. */
export function ToNextLevel({
  level,
  exact,
  state,
  bar = PLAIN_BAR,
  meaning,
  train,
}: {
  level: number;
  exact: number;
  state: string;
  bar?: string;
  meaning: (level: number) => string | null;
  train: string | null;
}) {
  const top = level >= 99;
  return (
    <section className="flex flex-col gap-3">
      {/* The low end of the climb leaves room for the number. */}
      <div className="relative pt-8">
        <p className="absolute left-0 top-0 flex items-baseline gap-2">
          <span className="font-display text-6xl font-bold leading-none tabular-nums">{level}</span>
          <span className="text-sm text-zinc-500">{state}</span>
        </p>
        <Ridge level={level} bar={bar} />
      </div>
      <div>
        <Bar share={top ? 1 : exact - level} color={bar} />
        <div className="mt-2 flex justify-between gap-6 text-sm">
          <p>
            <span className="block font-medium">Level {level}</span>
            <span className="text-zinc-600 dark:text-zinc-400">{meaning(Math.max(1, level))}</span>
          </p>
          {!top && (
            <p className="text-right">
              <span className="block font-medium">Level {level + 1}</span>
              <span className="text-zinc-600 dark:text-zinc-400">{meaning(level + 1)}</span>
            </p>
          )}
        </div>
      </div>
      {!top && train && (
        <p className="text-sm">
          <span className="font-medium">To get there:</span> {train}
        </p>
      )}
    </section>
  );
}
