// ---------------------------------------------------------------------------
// The baseline skills every person has, whether or not they work on them, and
// the consistency score ("+") for each. See docs/LEVELS.md for the full plan;
// performance levels are NOT here yet (standards still to be agreed).
//
// Tags feed skills. A tag goes where its owner put it, otherwise where its
// name fits, otherwise nowhere. A parent counts everything its parts count.
//
// Consistency = share of the last 104 weeks with at least one completion, on a
// 0–99 scale: 99 takes two years without an empty week. It's about showing up,
// not performance, so it doesn't depend on age or ability.
// ---------------------------------------------------------------------------

export type BaseSkill = { key: string; name: string; parent: string | null; words: string[] };

/** Keys are stored on tags — never rename one. */
export const BASE_SKILLS: BaseSkill[] = [
  { key: "fitness", name: "Physical fitness", parent: null, words: ["fitness", "exercise", "workout", "gym", "sport", "sports", "training", "physical"] },
  { key: "aerobic", name: "Aerobic endurance", parent: "fitness", words: ["aerobic", "cardio", "endurance", "run", "running", "jog", "jogging", "bike", "biking", "cycling", "row", "rowing", "swim", "swimming", "hike", "hiking", "walk", "walking", "ski", "skiing"] },
  { key: "anaerobic", name: "Anaerobic endurance", parent: "fitness", words: ["anaerobic", "hiit", "intervals", "crossfit"] },
  { key: "power", name: "Speed and power", parent: "fitness", words: ["power", "sprint", "sprints", "sprinting", "plyometrics", "jumping"] },
  { key: "strength", name: "Strength", parent: "fitness", words: ["strength", "lifting", "weights", "powerlifting", "climbing", "calisthenics"] },
  { key: "muscle", name: "Muscle building", parent: "fitness", words: ["hypertrophy", "bodybuilding", "muscle"] },
  { key: "mobility", name: "Mobility and balance", parent: "fitness", words: ["mobility", "flexibility", "stretch", "stretching", "yoga", "balance", "pilates"] },
  { key: "sleep", name: "Sleep and recovery", parent: null, words: ["sleep", "rest", "recovery", "bedtime"] },
  { key: "nutrition", name: "Nutrition", parent: null, words: ["nutrition", "food", "diet", "eating", "cooking", "meals", "water", "hydration"] },
  { key: "mind", name: "Mind and spirit", parent: null, words: ["mind", "mental", "spiritual", "spirit", "meditation", "meditate", "prayer", "church", "faith", "journal", "journaling", "gratitude", "mindfulness", "therapy"] },
  { key: "community", name: "Community and contribution", parent: null, words: ["community", "family", "friends", "volunteer", "volunteering", "service", "social", "giving"] },
];

const BY_KEY = new Map(BASE_SKILLS.map((s) => [s.key, s]));
export const NO_SKILL = "none";
export const isSkillKey = (k: unknown): k is string => typeof k === "string" && BY_KEY.has(k);

/** Best fit by whole words, most specific (deepest) skill first. */
export function guessSkill(tag: string): string | null {
  const words = new Set(tag.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  const hit = (s: BaseSkill) => s.words.some((w) => words.has(w));
  return (BASE_SKILLS.find((s) => s.parent && hit(s)) ?? BASE_SKILLS.find(hit))?.key ?? null;
}

export function skillOfTag(tag: string, stored: string | null): string | null {
  if (stored === NO_SKILL) return null;
  return isSkillKey(stored) ? stored : guessSkill(tag);
}

export const CONSISTENCY_WEEKS = 104;

export function consistencyScore(activeWeeks: number): number {
  const w = Math.min(CONSISTENCY_WEEKS, Math.max(0, activeWeeks));
  return w === 0 ? 0 : Math.max(1, Math.floor((99 * w) / CONSISTENCY_WEEKS));
}

export type SkillNode = {
  key: string;
  name: string;
  /** Distinct active weeks out of the last 104. */
  weeks: number;
  score: number;
  tags: string[];
  parts: SkillNode[];
};

export function buildSkillTree(
  tags: Array<{ name: string; skill: string | null; weeks: string[] }>
): SkillNode[] {
  const node = (s: BaseSkill): SkillNode & { set: Set<string> } => {
    const own = tags.filter((t) => t.skill === s.key);
    const parts = BASE_SKILLS.filter((c) => c.parent === s.key).map(node);
    const set = new Set([...own.flatMap((t) => t.weeks), ...parts.flatMap((p) => [...p.set])]);
    return {
      key: s.key,
      name: s.name,
      weeks: set.size,
      score: consistencyScore(set.size),
      tags: own.map((t) => t.name).sort((a, b) => a.localeCompare(b)),
      parts,
      set,
    };
  };
  const strip = ({ key, name, weeks, score, tags, parts }: SkillNode): SkillNode => ({
    key, name, weeks, score, tags, parts: parts.map(strip),
  });
  return BASE_SKILLS.filter((s) => !s.parent).map((s) => strip(node(s)));
}
