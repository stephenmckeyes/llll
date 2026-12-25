"use client";

// ---------------------------------------------------------------------------
// Foundations — the baseline skills everyone has, each with its consistency
// score. Always shown, even at 0. Tapping one shows its parts and which tags
// feed it.
// ---------------------------------------------------------------------------

import { useState } from "react";

import { CONSISTENCY_WEEKS, type SkillNode } from "@/lib/domain/skill-tree";

export function Foundations({ tree }: { tree: SkillNode[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Foundations</h2>
      <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {tree.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              aria-expanded={open === s.key}
              onClick={() => setOpen(open === s.key ? null : s.key)}
              className="flex w-full flex-col gap-2 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
            >
              <Line node={s} strong />
            </button>
            {open === s.key && (
              <div className="flex flex-col gap-4 px-4 pb-4 pt-1">
                {s.parts.map((p) => (
                  <div key={p.key} className="flex flex-col gap-1.5">
                    <Line node={p} />
                    <Tags tags={p.tags} />
                  </div>
                ))}
                {(s.parts.length === 0 || s.tags.length > 0) && <Tags tags={s.tags} />}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-zinc-500">
        The score is how many of the last {CONSISTENCY_WEEKS} weeks you showed up. 99 is two years without a gap.
      </p>
    </section>
  );
}

function Line({ node, strong = false }: { node: SkillNode; strong?: boolean }) {
  return (
    <>
      <span className="flex w-full items-baseline justify-between gap-3">
        <span className={strong ? "font-medium" : "text-sm"}>{node.name}</span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{node.score}</span>
      </span>
      <span
        role="progressbar"
        aria-label={`${node.name} consistency`}
        aria-valuenow={node.score}
        aria-valuemin={0}
        aria-valuemax={99}
        className="block h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
      >
        <span
          className="block h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
          style={{ width: `${(node.score / 99) * 100}%` }}
        />
      </span>
    </>
  );
}

function Tags({ tags }: { tags: string[] }) {
  return (
    <p className="text-xs text-zinc-500">
      {tags.length > 0 ? `From your tags: ${tags.join(", ")}` : "No tags count toward this yet."}
    </p>
  );
}
