// ---------------------------------------------------------------------------
// What the weeks of a plan will be like, in the order they come: the test, building up,
// lighter before each day it's for, and getting over it. Shown before anything goes on
// the calendar. Pure + tested; the weeks themselves are workout-growth.ts.
// ---------------------------------------------------------------------------

import { addDays, daysBetween, saySize } from "./mission";
import { goalsOf, nextGoal, phaseOf, type Grow } from "./workout-growth";
import { DAY_NAMES } from "./plan-text";
import { sessionsOnDate, type WorkoutPlan } from "./workout-plan";

export type StageKey = "test" | "build" | "heavy" | "taper" | "goal" | "recover";
export type Stage = {
  key: StageKey;
  from: string;
  /** Null: it goes on like this. */
  to: string | null;
  /** How long: "5 weeks"; a goal has its day instead. */
  when: string | null;
  title: string;
  text: string;
  /** The tests, one on a line. */
  lines: string[];
};

const HEAVY_DAYS = 42;
const MAX_DAYS = 740;

function keyOn(g: Grow, date: string): StageKey {
  const { phase } = phaseOf(g, date);
  if (phase === "test" || phase === "taper" || phase === "recover") return phase;
  return goalsOf(g).some((x) => x.heavy && x.date >= date && daysBetween(date, x.date) <= HEAVY_DAYS) ? "heavy" : "build";
}

/** How far the long days of a stretch go: "Your longest run goes from 3 mi to 10 mi." */
function longest(plan: WorkoutPlan, from: string, to: string, unit: "km" | "mi"): string[] {
  const best = new Map<string, number[]>();
  for (let d = from; d <= to; d = addDays(d, 1))
    for (const s of sessionsOnDate(plan, d)) {
      const e = s.slot === "long" ? s.workout?.exercises.find((x) => x.type && x.distanceM) : undefined;
      if (e) best.set(e.type!, [...(best.get(e.type!) ?? []), e.distanceM!]);
    }
  const ONE: Record<string, string> = { run: "run", hike: "hike", bike: "ride", swim: "swim", ski: "ski" };
  return [...best].flatMap(([type, m]) => {
    const size = (distanceM: number) => saySize(type as "run", { distanceM, climbM: 0 }, unit);
    const [first, top] = [size(m[0]), size(Math.max(...m))];
    return first === top ? [] : [`Your longest ${ONE[type]} goes from ${first} to ${top}.`];
  });
}

export function roadOf(plan: WorkoutPlan, unit: "km" | "mi"): Stage[] {
  const g = plan.grow;
  if (!g) return [];
  const goals = goalsOf(g);
  const last = goals.at(-1)?.date ?? null;
  const end = last ?? addDays(g.since, 7 * 12 - 1);
  const parts: Array<{ key: StageKey; from: string; to: string }> = [];
  for (let d = g.since, n = 0; d <= end && n < MAX_DAYS; d = addDays(d, 1), n++) {
    const key = goals.some((x) => x.date === d) ? "goal" : keyOn(g, d);
    const now = parts.at(-1);
    if (now && now.key === key && key !== "goal") now.to = d;
    else parts.push({ key, from: d, to: d });
  }
  const lifts = goals.some((x) => !x.heavy);
  let built = false;
  return parts.map(({ key, from, to }): Stage => {
    const open = last === null && to === end;
    const days = daysBetween(from, to) + 1;
    const weeks = Math.round(days / 7);
    const when = key === "goal" || open ? null : days < 7 ? `${days} day${days === 1 ? "" : "s"}` : `${weeks} week${weeks === 1 ? "" : "s"}`;
    const at = { key, from, to: open ? null : to, when, lines: [] as string[] };
    const next = nextGoal(g, from);
    if (key === "goal") return { ...at, title: goals.find((x) => x.date === from)!.name, text: "" };
    if (key === "test") {
      const lines: string[] = [];
      for (let d = from; d <= to; d = addDays(d, 1))
        for (const s of sessionsOnDate(plan, d).filter((x) => x.name.startsWith("TEST: "))) {
          const list = s.workout?.exercises ?? [];
          const what = list[0]?.type ? saySize(list[0].type, { distanceM: list[0].distanceM ?? 0, climbM: 0 }, unit) : list.map((e, i) => (i ? e.name.toLowerCase() : e.name)).join(", ");
          lines.push(`${DAY_NAMES[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]}, ${s.name}. ${what}`);
        }
      return { ...at, title: "Test week", text: lines.length ? "Everything else that week stays easy to manage. Your numbers set the weights, and show later how far you’ve come." : "A normal first week: nothing in it can be timed or weighed.", lines };
    }
    if (key === "taper") return { ...at, title: "Lighter", text: next!.heavy && lifts ? `Less lifting, so you’re fresh for ${next!.name}. Everything else goes on.` : `About half as much, so you’re fresh for ${next!.name}.` };
    if (key === "recover") return { ...at, title: "Recover", text: `${goals.findLast((x) => x.date < from)?.heavy && lifts ? "A light week of lifting" : "A light week"}${next ? `, then on to ${next.name}` : ""}.` };
    if (key === "heavy") return { ...at, title: "Heavier, shorter sets", text: "Sets of 3 with more weight, so heavy feels normal on the day." };
    const again = built;
    built = true;
    return {
      ...at,
      title: again ? "Build up again" : "Build up",
      text: [again ? "" : "A little more each week: a rep or two, then some weight.", ...longest(plan, from, to, unit), again ? "" : "Every fourth week is easier, so you recover."].filter(Boolean).join(" ") || "A little more each week, from where you were.",
    };
  });
}
