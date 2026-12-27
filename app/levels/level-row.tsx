// Shared pieces of the Levels pages: a tappable row with a level and a bar, and
// the large level at the top of a page.

import { PendingLink } from "@/app/_components/pending-link";
import type { AbilityStanding } from "@/lib/domain/abilities";
import type { SkillStanding } from "@/lib/domain/levels";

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

function Bar({ level }: { level: number }) {
  return (
    <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
      <span
        className="block h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
        style={{ width: `${(level / 99) * 100}%` }}
      />
    </span>
  );
}

export function LevelRow({
  href,
  name,
  detail,
  level,
  state,
  badge,
}: {
  href: string;
  name: string;
  detail: string;
  level: number | null;
  state?: string;
  badge?: string;
}) {
  return (
    <li>
      <PendingLink
        href={href}
        className="flex w-full items-center gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900"
      >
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
          {level !== null && <Bar level={level} />}
        </span>
        <span className="w-16 shrink-0 text-right">
          <span className="block text-2xl font-semibold tabular-nums">{level ?? "–"}</span>
          {level !== null && state && <span className="block text-xs text-zinc-500">{state}</span>}
        </span>
        <span aria-hidden className="shrink-0 text-zinc-400">
          ›
        </span>
      </PendingLink>
    </li>
  );
}

export const rowList =
  "flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800";

export function BigLevel({ level, state, meaning }: { level: number; state: string; meaning: string | null }) {
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="text-5xl font-semibold tabular-nums">{level}</span>
        <span className="text-sm text-zinc-500">{state}</span>
      </p>
      <Bar level={level} />
      {meaning && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{meaning}</p>}
    </div>
  );
}
