// ---------------------------------------------------------------------------
// What one logged workout changed: the levels that went up, how that compares with
// what the mission takes, and adventures it brought into reach. Shown once, right
// after it's saved (user, Dec 31). Pure + tested.
// ---------------------------------------------------------------------------

import type { DistUnit } from "./cardio";
import type { Lifts } from "./abilities";
import { SKILLS, SPORTS, fitnessFrom, outlook, standing, type LevelResult, type Sized } from "./levels";
import { needsOf } from "./needs";
import type { MySteps } from "./steps";
import { haversineKm } from "./adventures";
import { liftStanding, scoreSets } from "./strength";

export type GainRow = {
  /** The Levels page it opens. */
  key: string;
  emoji: string;
  name: string;
  was: string | null;
  now: string;
  /** Where the bar was, where it is, and where the mission needs it, 0 to 1. */
  from: number;
  to: number;
  mark: number | null;
  note: string | null;
};
export type Opened = { count: number; near: Array<{ id: string; name: string }> };
export type Gains = {
  rows: GainRow[];
  mission: { id: string; name: string; done: number; total: number } | null;
  opened: Opened;
};

export type NearAdventure = Sized & { id: string; name: string; lat: number; lng: number };
/** Far enough for a day out. */
const NEAR_KM = 150;

/** `id` of a logged result starts with its completion's id. */
const without = <T extends { id: string }>(list: T[], completionId: string): T[] =>
  list.filter((r) => !r.id.startsWith(`${completionId}:`));

export function gainsFrom(x: {
  completionId: string;
  results: LevelResult[];
  lifts: Lifts;
  steps: MySteps;
  today: string;
  unit: DistUnit;
  mission: { name: string; goal: Sized | null } | null;
}): GainRow[] {
  const before = without(x.results, x.completionId);
  const rows: GainRow[] = [];
  const skip = new Set<string>();

  const goal = x.mission?.goal;
  const [then, now] = goal
    ? [before, x.results].map((r) => {
        const o = outlook(goal, fitnessFrom(r, x.today, x.steps));
        return o ? needsOf(o, x.unit, goal.distanceKm && goal.distanceKm * 1000) : [];
      })
    : [[], []];
  now.forEach((n, i) => {
    skip.add(n.key);
    // A run's place on hiking's scale is said once.
    if (n.key === "distance" || n.key === "skiing") skip.add("hiking");
    const old = then[i];
    if (n.mine === null || n.share <= old.share) return;
    rows.push({
      key: n.key,
      emoji: n.emoji,
      name: n.name,
      was: old.mine,
      now: n.mine,
      from: old.share,
      to: n.share,
      mark: n.mark,
      note: n.share >= n.mark ? `As big as ${x.mission!.name} takes` : `${x.mission!.name}: ${n.takes.charAt(0).toLowerCase()}${n.takes.slice(1)}`,
    });
  });

  const more: Array<GainRow & { up: number }> = [];
  const add = (
    row: Pick<GainRow, "key" | "emoji" | "name">,
    s0: { level: number; exact: number; state: string } | null,
    s1: { level: number; exact: number; state: string } | null
  ) => {
    // One from over a year ago is starting again, not going down.
    const old = s0?.state === "old" ? null : s0;
    if (!s1 || skip.has(row.key) || (old && s1.exact <= old.exact + 0.05)) return;
    const same = old?.level === s1.level;
    more.push({
      ...row,
      was: old && !same ? String(old.level) : null,
      now: String(s1.level),
      from: (old?.exact ?? 0) / 99,
      to: s1.exact / 99,
      mark: null,
      note: same ? `Closer to ${s1.level + 1}` : old ? null : "Your first level here",
      up: s1.exact - (old?.exact ?? 0),
    });
  };
  for (const s of SKILLS)
    add({ key: s.key, emoji: SPORTS[s.sport].emoji, name: s.name }, standing(before, s.key, x.today), standing(x.results, s.key, x.today));

  const mine = x.lifts.sets.filter((s) => s.id.startsWith(`${x.completionId}:`));
  if (mine.length > 0) {
    const [old, all] = [without(x.lifts.sets, x.completionId), x.lifts.sets].map((sets) => scoreSets(sets, x.lifts.weights));
    for (const l of new Map(scoreSets(mine, x.lifts.weights).map((s) => [s.lift.key, s.lift])).values())
      add({ key: l.key, emoji: "🏋️", name: l.name }, liftStanding(old, l.key, x.today), liftStanding(all, l.key, x.today));
  }
  more.sort((a, b) => b.up - a.up);
  return [...rows, ...more.map(({ up: _, ...r }) => r)].slice(0, 2);
}

/** Adventures the workout brought from "not yet" to ready: the biggest ones a day trip away. */
export function openedBy(x: {
  completionId: string;
  results: LevelResult[];
  steps: MySteps;
  today: string;
  adventures: NearAdventure[];
  done: ReadonlySet<string>;
  city: { lat: number; lng: number } | null;
}): Opened {
  const then = fitnessFrom(without(x.results, x.completionId), x.today, x.steps);
  const now = fitnessFrom(x.results, x.today, x.steps);
  const opened = x.adventures.flatMap((a) => {
    if (x.done.has(a.id) || (x.city && haversineKm(x.city, a) > NEAR_KM)) return [];
    const o = outlook(a, now);
    return o?.verdict === "ready" && outlook(a, then)?.verdict !== "ready" ? [{ id: a.id, name: a.name, needs: o.needs ?? 0 }] : [];
  });
  opened.sort((a, b) => b.needs - a.needs || a.name.localeCompare(b.name));
  // Without a city there's no telling what's near, so only how many.
  return { count: opened.length, near: x.city ? opened.slice(0, 2).map(({ id, name }) => ({ id, name })) : [] };
}
