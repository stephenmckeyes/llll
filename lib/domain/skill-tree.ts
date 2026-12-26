// The areas Levels covers. One kind of level only: objective, the same for
// everyone, proven by a real activity or adventure. The standards are still
// being agreed (docs/LEVELS.md), so nothing here has a level yet.

export type SkillArea = { key: string; name: string; parts: string[] };

export const SKILL_AREAS: SkillArea[] = [
  {
    key: "fitness",
    name: "Physical fitness",
    parts: [
      "Aerobic endurance",
      "Anaerobic endurance",
      "Speed and power",
      "Strength",
      "Muscle building",
      "Mobility and balance",
    ],
  },
  { key: "sleep", name: "Sleep and recovery", parts: [] },
  { key: "nutrition", name: "Nutrition", parts: [] },
  { key: "mind", name: "Mind and spirit", parts: [] },
  { key: "community", name: "Community and contribution", parts: [] },
];
