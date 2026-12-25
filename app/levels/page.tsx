// ---------------------------------------------------------------------------
// /levels — Levels v1 (migration 0099). Every tag you use is a skill: each
// completion earns XP in its activity's tags. Adventures you've done earn XP
// per adventure type. All calculated on read — see lib/domain/levels.ts.
// ---------------------------------------------------------------------------

import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import type { AdventureCategory, AdventureSkill } from "@/lib/domain/adventures";
import { XP_PER_COMPLETION, adventureLevels, levelFromXp } from "@/lib/domain/levels";
import { buildSkillTree, skillOfTag } from "@/lib/domain/skill-tree";

import { Foundations } from "./foundations";
import { LevelsView, type SkillRow } from "./levels-view";

function todayIn(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default async function LevelsPage() {
  const { supabase, user, profile } = await requireOnboardedUser();
  const today = todayIn((profile as { timezone?: string | null }).timezone ?? "UTC");
  const [totalsRes, tagsRes, doneRes, weeksRes] = await Promise.all([
    supabase.rpc("get_my_skill_totals", { p_today: today }),
    supabase.from("tags").select("id, name, color, counts_as_skill, skill_key, archived_at"),
    supabase
      .from("adventure_completions")
      .select("completed_on, adventures!inner(category, skill_level)")
      .eq("user_id", user.id),
    supabase.rpc("get_my_skill_weeks", { p_today: today }),
  ]);

  const tagBy = new Map(
    (
      (tagsRes.data ?? []) as Array<{
        id: string;
        name: string;
        color: string;
        counts_as_skill: boolean;
        skill_key: string | null;
        archived_at: string | null;
      }>
    ).map((t) => [t.name, t])
  );
  const skills: SkillRow[] = (
    (totalsRes.data ?? []) as Array<{ tag: string; total: number; recent: number; last_on: string | null }>
  )
    .map((r) => {
      const t = tagBy.get(r.tag);
      return {
        tagId: t?.id ?? null,
        name: r.tag,
        color: t?.color ?? null,
        counts: t?.counts_as_skill ?? true,
        skill: skillOfTag(r.tag, t?.skill_key ?? null),
        total: r.total,
        recent: r.recent,
        info: levelFromXp(r.total * XP_PER_COMPLETION),
      };
    })
    .sort((a, b) => b.info.xp - a.info.xp || a.name.localeCompare(b.name));

  const tree = buildSkillTree(
    ((weeksRes.data ?? []) as Array<{ tag: string; weeks: string[] }>)
      .filter((w) => tagBy.get(w.tag)?.counts_as_skill ?? true)
      .map((w) => ({
        name: w.tag,
        skill: skillOfTag(w.tag, tagBy.get(w.tag)?.skill_key ?? null),
        weeks: w.weeks,
      }))
  );

  type Adv = { category: AdventureCategory; skill_level: AdventureSkill };
  const adventures = adventureLevels(
    ((doneRes.data ?? []) as unknown as Array<{ completed_on: string; adventures: Adv | Adv[] }>).flatMap(
      (d) =>
        (Array.isArray(d.adventures) ? d.adventures : [d.adventures]).map((a) => ({
          category: a.category,
          skillLevel: a.skill_level,
          doneOn: d.completed_on,
        }))
    )
  );

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Levels</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Every completion earns {XP_PER_COMPLETION} XP in that activity&rsquo;s tags. Missing one never costs you.
          </p>
          <PendingLink
            href="/reviews"
            className="inline-flex min-h-9 items-center text-sm text-zinc-500 underline underline-offset-2"
          >
            Your reviews
          </PendingLink>
        </div>
        <NotificationBell />
      </header>
      {totalsRes.error || weeksRes.error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          Couldn&rsquo;t load your levels. Try again in a moment.
        </p>
      ) : (
        <>
          <Foundations tree={tree} />
          <LevelsView skills={skills} adventures={adventures} />
        </>
      )}
    </main>
  );
}
