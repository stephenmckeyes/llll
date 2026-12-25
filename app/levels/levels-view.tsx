"use client";

// ---------------------------------------------------------------------------
// LevelsView — total level, one row per skill (tag) with its level and bar,
// and one per adventure type. Tapping a skill shows what earned it, and lets
// you take the tag off this page (kept under "Not counted").
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { getSkillActivities, setTagCountsAsSkill, setTagSkill } from "@/app/actions/levels";
import { CATEGORY_LABEL } from "@/lib/domain/adventures";
import type { AdventureLevel, LevelInfo } from "@/lib/domain/levels";
import { BASE_SKILLS, NO_SKILL } from "@/lib/domain/skill-tree";
import { TAG_COLOR_FALLBACK, tagDotClasses, type TagColor } from "@/lib/domain/tags";

export type SkillRow = {
  /** null = the tag has no saved row (old free-text tag), so it can't be hidden. */
  tagId: string | null;
  name: string;
  color: string | null;
  counts: boolean;
  /** Baseline skill it counts toward, if any. */
  skill: string | null;
  total: number;
  recent: number;
  info: LevelInfo;
};

const linkBtn = "py-1 text-xs font-medium underline underline-offset-2 disabled:opacity-50";

function LevelBar({ info, label }: { info: LevelInfo; label: string }) {
  const pct = Math.round((info.into / info.span) * 100);
  return (
    <div
      role="progressbar"
      aria-label={`${label}: progress to level ${info.level + 1}`}
      aria-valuenow={info.into}
      aria-valuemin={0}
      aria-valuemax={info.span}
      className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
    >
      <div className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function LevelsView({ skills, adventures }: { skills: SkillRow[]; adventures: AdventureLevel[] }) {
  const router = useRouter();
  const [openName, setOpenName] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, Array<{ id: string; name: string; total: number }>>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const counted = skills.filter((s) => s.counts);
  const hidden = skills.filter((s) => !s.counts);
  const totalLevel =
    counted.reduce((n, s) => n + s.info.level, 0) + adventures.reduce((n, a) => n + a.info.level, 0);
  const totalXp =
    counted.reduce((n, s) => n + s.info.xp, 0) + adventures.reduce((n, a) => n + a.info.xp, 0);

  function toggle(name: string) {
    if (openName === name) return setOpenName(null);
    setOpenName(name);
    if (!detail[name]) {
      void getSkillActivities(name).then((rows) => setDetail((d) => ({ ...d, [name]: rows })));
    }
  }
  function setCounts(s: SkillRow, counts: boolean) {
    setError(null);
    startTransition(async () => {
      const r = await setTagCountsAsSkill(s.tagId!, counts);
      if ("error" in r) setError(r.error);
      else {
        setOpenName(null);
        router.refresh();
      }
    });
  }

  function setSkill(s: SkillRow, skill: string) {
    setError(null);
    startTransition(async () => {
      const r = await setTagSkill(s.tagId!, skill);
      if ("error" in r) setError(r.error);
      else router.refresh();
    });
  }

  if (skills.length === 0 && adventures.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
        No levels yet. Add a tag to an activity on your{" "}
        <Link href="/" className="underline underline-offset-2">
          schedule
        </Link>{" "}
        and complete it to start one.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="flex items-baseline gap-3">
        <span className="text-4xl font-semibold tabular-nums tracking-tight">{totalLevel}</span>
        <span className="text-sm text-zinc-500">total level · {totalXp.toLocaleString()} XP</span>
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {counted.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Skills</h2>
          <ul className="flex flex-col gap-2">
            {counted.map((s) => {
              const open = openName === s.name;
              const rows = detail[s.name];
              return (
                <li key={s.name} className="rounded-md border border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => toggle(s.name)}
                    aria-expanded={open}
                    className="flex w-full flex-col gap-2 rounded-md px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 font-medium">
                        <span
                          aria-hidden
                          className={`size-2.5 shrink-0 rounded-full ${tagDotClasses(
                            (s.color ?? TAG_COLOR_FALLBACK) as TagColor
                          )}`}
                        />
                        <span className="truncate">{s.name}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">Level {s.info.level}</span>
                    </span>
                    <LevelBar info={s.info} label={s.name} />
                    <span className="flex w-full justify-between gap-2 text-xs text-zinc-500">
                      <span>
                        {s.total.toLocaleString()} done · {s.recent} in the last 4 weeks
                      </span>
                      <span className="shrink-0 tabular-nums">{s.info.toNext.toLocaleString()} XP to go</span>
                    </span>
                  </button>
                  {open && (
                    <div className="flex flex-col gap-1 border-t border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
                      {!rows ? (
                        <p className="text-xs text-zinc-500">Loading…</p>
                      ) : (
                        rows.map((r) => (
                          <p key={r.id} className="flex justify-between gap-2">
                            <span className="min-w-0 truncate">{r.name}</span>
                            <span className="shrink-0 tabular-nums text-zinc-500">{r.total}</span>
                          </p>
                        ))
                      )}
                      {s.tagId && (
                        <label className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span>Counts toward</span>
                          <select
                            value={s.skill ?? NO_SKILL}
                            disabled={pending}
                            onChange={(e) => setSkill(s, e.target.value)}
                            className="min-h-11 rounded-md border border-zinc-300 bg-white px-2 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm"
                          >
                            <option value={NO_SKILL}>No foundation</option>
                            {BASE_SKILLS.map((b) => (
                              <option key={b.key} value={b.key}>
                                {b.parent ? "– " : ""}
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {s.tagId && (
                        <button type="button" disabled={pending} onClick={() => setCounts(s, false)} className={`${linkBtn} mt-1 self-start`}>
                          Don&rsquo;t count this tag
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {adventures.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Adventures</h2>
          <ul className="flex flex-col gap-2">
            {adventures.map((a) => (
              <li key={a.category} className="flex flex-col gap-2 rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium">{CATEGORY_LABEL[a.category]}</span>
                  <span className="text-sm font-semibold tabular-nums">Level {a.info.level}</span>
                </span>
                <LevelBar info={a.info} label={CATEGORY_LABEL[a.category]} />
                <span className="flex justify-between gap-2 text-xs text-zinc-500">
                  <span>{a.done} done</span>
                  <span className="tabular-nums">{a.info.toNext.toLocaleString()} XP to go</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hidden.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">Not counted</h2>
          <ul>
            {hidden.map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{s.name}</span>
                <button type="button" disabled={pending} onClick={() => setCounts(s, true)} className={linkBtn}>
                  Count it
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
