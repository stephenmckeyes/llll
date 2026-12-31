// ---------------------------------------------------------------------------
// What a mission takes next to what someone has, as rows for the Levels page.
// The numbers come from outlook() (levels.ts). Pure + tested.
// ---------------------------------------------------------------------------

import type { DistUnit } from "./cardio";
import { formatDistance } from "./adventures";
import { SKILL_NAME, SPORTS, skillFor, type Outlook } from "./levels";
import { STEP_COUNT, stepRange } from "./steps";

export type Need = {
  /** The Levels page it opens: /levels/<key>. */
  key: string;
  emoji: string;
  name: string;
  /** What it takes, in words. */
  takes: string;
  /** Theirs, or null when nothing's on record. */
  mine: string | null;
  /** Both on the same track, 0 to 1. */
  share: number;
  mark: number;
};

const level = (key: "hiking" | "cycling" | "climbing", needs: number, mine: number | null, takes = `Takes about level ${needs}`): Need => ({
  key,
  emoji: SPORTS[skillFor(key).sport].emoji,
  name: SKILL_NAME[key],
  takes,
  mine: mine === null ? null : String(mine),
  share: (mine ?? 0) / 99,
  mark: needs / 99,
});

export function needsOf(o: Outlook, unit: DistUnit, goalM: number | null = null): Need[] {
  const out: Need[] = [];
  if (o.kind === "climb") {
    out.push(level("climbing", o.needs!, o.mine, `Takes about level ${o.needs} (${o.grade!.needs})`));
    if (o.approach) out.push(level("hiking", o.approach.needs, o.approach.mine));
  } else if (o.kind === "hike") out.push(level("hiking", o.needs!, o.mine));
  else if (o.kind === "bike") out.push(level("cycling", o.needs!, o.mine));
  else if (o.kind === "run")
    // On hiking's scale, from runs alone.
    out.push({ ...level("hiking", o.needs!, o.mine), key: "distance", emoji: SPORTS.run.emoji, name: "Your biggest run" });
  else if (o.kind === "ski") out.push({ ...level("hiking", o.needs!, o.mine), key: "skiing", emoji: SPORTS.ski.emoji, name: "Your biggest ski" });
  else if (o.kind === "swim" && goalM) {
    const top = Math.max(goalM, o.longestM ?? 0);
    out.push({
      key: "swimming",
      emoji: SPORTS.swim.emoji,
      name: "Your longest swim",
      takes: `It’s ${formatDistance(goalM / 1000, unit)}`,
      mine: o.longestM ? formatDistance(o.longestM / 1000, unit) : null,
      share: (o.longestM ?? 0) / top,
      mark: goalM / top,
    });
  }
  if (o.steps) {
    const { skill, min, max, mine } = o.steps;
    // Where you choose what to ride, its easiest part is enough (steps.ts).
    const needs = skill.category === "downhill" || skill.category === "surf" ? min : max;
    out.push({
      key: skill.key,
      emoji: skill.emoji,
      name: skill.name,
      takes: stepRange(skill, min, max),
      mine: mine === null ? null : stepRange(skill, mine),
      share: (mine ?? 0) / STEP_COUNT,
      mark: needs / STEP_COUNT,
    });
  }
  return out;
}
