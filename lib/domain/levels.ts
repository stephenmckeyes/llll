// ---------------------------------------------------------------------------
// Levels — pure math. XP is derived, never stored:
//   - every completion of an activity earns XP in each of its tags;
//   - every adventure done earns XP in that adventure type, more if harder.
// Missing something never takes XP away.
//
// Reaching level L takes 50 · L · (L − 1) XP in total, so each level needs
// 100 XP more than the last: level 2 = 10 completions, 5 = 100, 10 = 450.
// ---------------------------------------------------------------------------

import type { Adventure, AdventureCategory, AdventureSkill } from "@/lib/domain/adventures";

export const XP_PER_COMPLETION = 10;
export const ADVENTURE_XP: Record<AdventureSkill, number> = {
  beginner: 50,
  intermediate: 100,
  advanced: 200,
  expert: 400,
};

export type LevelInfo = {
  level: number;
  xp: number;
  /** XP earned inside the current level, and how much the level spans. */
  into: number;
  span: number;
  toNext: number;
};

export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelFromXp(xpRaw: number): LevelInfo {
  const xp = Math.max(0, Math.floor(xpRaw));
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2));
  // Settle floating-point edges exactly on a boundary.
  while (xpForLevel(level + 1) <= xp) level++;
  while (level > 1 && xpForLevel(level) > xp) level--;
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, xp, into: xp - base, span: next - base, toNext: next - xp };
}

export type AdventureLevel = { category: AdventureCategory; done: number; info: LevelInfo };

/** One level per adventure type the viewer has done something in. */
export function adventureLevels(
  adventures: Array<Pick<Adventure, "category" | "skillLevel" | "doneOn">>
): AdventureLevel[] {
  const by = new Map<AdventureCategory, { xp: number; done: number }>();
  for (const a of adventures) {
    if (!a.doneOn) continue;
    const cur = by.get(a.category) ?? { xp: 0, done: 0 };
    cur.xp += ADVENTURE_XP[a.skillLevel];
    cur.done += 1;
    by.set(a.category, cur);
  }
  return [...by.entries()]
    .map(([category, v]) => ({ category, done: v.done, info: levelFromXp(v.xp) }))
    .sort((a, b) => b.info.xp - a.info.xp || a.category.localeCompare(b.category));
}
