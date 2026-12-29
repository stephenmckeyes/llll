// ---------------------------------------------------------------------------
// Skills that mix knowledge and coordination (/levels/skills). No number from
// 1 to 99: nothing measures them, and the places already post a rating (run
// colors, river classes). You pick the hardest step you can do, and places say
// which steps they offer. Sources: docs/SKILL-BASELINES.md. Pure, tested.
// ---------------------------------------------------------------------------

export type StepSkillKey = "downhill" | "snowboarding" | "surfing" | "whitewater" | "mtb";

export type StepSkill = {
  key: StepSkillKey;
  name: string;
  emoji: string;
  /** The adventure type it's for. */
  category: "downhill" | "surf" | "paddle" | "bike";
  /** Around the short names: "Class " + "III", "blue" + " runs". */
  before: string;
  after: string;
  /** Easiest first, always five. */
  steps: Array<{ short: string; can: string }>;
  note: string;
};

const SLOPES = (verb: string): StepSkill["steps"] => [
  { short: "learner", can: "I'm learning to stop and turn." },
  { short: "green", can: "I can turn and stop whenever I want on a green run." },
  { short: "blue", can: `I can ${verb} blue runs in control, even when they get bumpy.` },
  { short: "black", can: `I can ${verb} steep black runs in control, groomed or not.` },
  { short: "double black", can: `I can ${verb} the steepest runs on the mountain in any snow.` },
];
const SLOPE_NOTE =
  "Colors are set by each mountain, so a blue at a big one can be harder than a black at a small one. In Europe, count a red run as a hard blue.";

export const STEP_SKILLS: StepSkill[] = [
  {
    key: "downhill",
    name: "Downhill skiing",
    emoji: "⛷️",
    category: "downhill",
    before: "",
    after: " runs",
    steps: SLOPES("ski"),
    note: SLOPE_NOTE,
  },
  {
    key: "snowboarding",
    name: "Snowboarding",
    emoji: "🏂",
    category: "downhill",
    before: "",
    after: " runs",
    steps: SLOPES("ride"),
    note: SLOPE_NOTE,
  },
  {
    key: "surfing",
    name: "Surfing",
    emoji: "🏄",
    category: "surf",
    before: "",
    after: " waves",
    steps: [
      { short: "learner", can: "I can stand up on broken, foamy waves near the shore." },
      { short: "small", can: "I can paddle out and catch unbroken waves up to waist height on my own." },
      { short: "head-high", can: "I can ride along the face in both directions, turn, and keep out of others' way." },
      { short: "overhead", can: "I can surf powerful waves taller than me, including over reef." },
      { short: "heavy", can: "I can surf big, hollow waves that break hard in shallow water." },
    ],
    note: "Waves change by the day. A beach is rated for an ordinary day, so check the forecast and ask locally before you paddle out.",
  },
  {
    key: "whitewater",
    name: "Whitewater paddling",
    emoji: "🛶",
    category: "paddle",
    before: "Class ",
    after: "",
    steps: [
      { short: "I", can: "I can steer on moving water with small waves." },
      { short: "II", can: "I can steer through easy rapids with clear, wide channels." },
      { short: "III", can: "I can handle uneven waves and tight turns, and get myself to shore after a swim." },
      { short: "IV", can: "I can scout powerful rapids and make precise moves in them." },
      { short: "V", can: "I can run long, violent rapids where a mistake is dangerous." },
    ],
    note: "A river counts as its hardest rapid. This is for steering your own boat. Guided raft trips take beginners down harder water. Cold, high or remote water is harder than its class.",
  },
  {
    key: "mtb",
    name: "Mountain biking",
    emoji: "🚵",
    category: "bike",
    before: "",
    after: " trails",
    steps: [
      { short: "white", can: "I can ride wide, smooth dirt paths." },
      { short: "green", can: "I can ride gentle, firm trails with small bumps." },
      { short: "blue", can: "I can ride narrow trails with rocks, roots and short steep parts." },
      { short: "black", can: "I can ride steep, loose or rocky trails with obstacles I can't go around." },
      { short: "double black", can: "I can ride the steepest trails, with big drops and obstacles." },
    ],
    note: "A blue in one place can be a black in another. This is about the riding itself; how far you can go is Cycling, under Fitness.",
  },
];

export const STEP_COUNT = 5;

export const stepSkillFor = (key: string): StepSkill | null => STEP_SKILLS.find((s) => s.key === key) ?? null;
/** The skills a place of this type is rated in: skis and a snowboard share the same runs. */
export const stepSkillsOf = (category: string): StepSkill[] => STEP_SKILLS.filter((s) => s.category === category);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Mid-sentence: "blue runs", "Class III", "learner to head-high waves". */
export function rangeText(skill: StepSkill, min: number, max: number = min): string {
  const from = skill.steps[min - 1].short;
  const to = skill.steps[max - 1].short;
  return `${skill.before}${min === max ? from : `${from} to ${to}`}${skill.after}`;
}
/** On its own: "Blue runs". */
export const stepRange = (skill: StepSkill, min: number, max: number = min): string => cap(rangeText(skill, min, max));

/** The hardest step the person picked, per skill. */
export type MySteps = Partial<Record<StepSkillKey, number>>;

/** Known skills with a whole step from 1 to 5; anything else is dropped. */
export function cleanSteps(rows: Array<{ skill: unknown; step: unknown }>): MySteps {
  const out: MySteps = {};
  for (const { skill, step } of rows) {
    const s = typeof skill === "string" ? stepSkillFor(skill) : null;
    if (s && Number.isInteger(step) && (step as number) >= 1 && (step as number) <= STEP_COUNT) out[s.key] = step as number;
  }
  return out;
}

export type StepMatch = {
  /** The one that decides: the person's best of the skills that fit. */
  skill: StepSkill;
  min: number;
  max: number;
  mine: number | null;
  verdict: "ready" | "stretch" | "not_yet" | null;
};

/**
 * At a ski area or a beach you choose what to ride, so its easiest part decides.
 * A river or a bike trail comes whole, so its hardest part does.
 */
const chooses = (category: string) => category === "downhill" || category === "surf";

/** How a place's rating compares with the person's step. Null when it has no rating. */
export function stepMatch(
  a: { category: string; skillMin?: number | null; skillMax?: number | null },
  mine: MySteps
): StepMatch | null {
  const skills = stepSkillsOf(a.category);
  if (skills.length === 0 || !a.skillMin || !a.skillMax) return null;
  const best = skills.reduce((x, y) => ((mine[y.key] ?? 0) > (mine[x.key] ?? 0) ? y : x));
  const step = mine[best.key] ?? null;
  const short = (chooses(a.category) ? a.skillMin : a.skillMax) - (step ?? 0);
  return {
    skill: best,
    min: a.skillMin,
    max: a.skillMax,
    mine: step,
    verdict: step === null ? null : short <= 0 ? "ready" : short === 1 ? "stretch" : "not_yet",
  };
}

/** Something there suits the person: not too hard, and not all easier than they're used to. */
export const atMyStep = (m: StepMatch): boolean => m.verdict === "ready" && m.max >= m.mine!;
