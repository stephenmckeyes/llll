// What a coach coaches, and which of those a page under /levels leads to.
// Keys are also checked in the database (migrations 0117 + 0121).

import { abilityFor } from "./abilities";
import { healthFor } from "./health";
import { isSkillKey, skillFor } from "./levels";
import { stepSkillFor } from "./steps";
import { areaFor, liftFor } from "./strength";

export const SPECIALTIES = [
  { key: "running", name: "Running", emoji: "🏃" },
  { key: "hiking", name: "Hiking", emoji: "🥾" },
  { key: "cycling", name: "Cycling", emoji: "🚴" },
  { key: "swimming", name: "Swimming", emoji: "🏊" },
  { key: "skiing", name: "Skiing", emoji: "⛷️" },
  { key: "climbing", name: "Climbing", emoji: "🧗" },
  { key: "strength", name: "Strength", emoji: "🏋️" },
  { key: "mobility", name: "Mobility & balance", emoji: "🧘" },
  { key: "sleep", name: "Sleep", emoji: "😴" },
  { key: "nutrition", name: "Nutrition", emoji: "🥦" },
] as const;
export type Specialty = (typeof SPECIALTIES)[number]["key"];

export const isSpecialty = (v: unknown): v is Specialty => SPECIALTIES.some((s) => s.key === v);
export const specialtyName = (key: Specialty): string => SPECIALTIES.find((s) => s.key === key)!.name;
export const specialtyEmoji = (key: Specialty): string => SPECIALTIES.find((s) => s.key === key)!.emoji;

/** The name of something with its own level, or null when there is none. */
export const levelName = (key: string): string | null =>
  (isSkillKey(key) ? skillFor(key) : (abilityFor(key) ?? healthFor(key) ?? areaFor(key) ?? liftFor(key) ?? stepSkillFor(key)))?.name ?? null;

/** Pages under /levels that hold others. */
const GROUPS: Record<string, string> = {
  fitness: "Fitness",
  workout: "Workout plan",
  skills: "Skills",
  certificates: "Certificates",
};

/** The name of any page under /levels: each leads to a coach, and back. */
export const levelPageName = (key: string): string | null => levelName(key) ?? GROUPS[key] ?? null;

/** Anything with its own level can be starred; sleep and nutrition are always on the first page. */
export const canFavorite = (key: string): boolean => levelName(key) !== null && !healthFor(key);

/** The coaches a level page leads to. */
export function specialtyOf(levelKey: string): Specialty | null {
  if (isSpecialty(levelKey)) return levelKey;
  if (isSkillKey(levelKey)) return "running"; // the other sports matched above
  if (areaFor(levelKey) || liftFor(levelKey) || levelKey === "muscular" || levelKey === "workout") return "strength";
  if (levelKey === "balance") return "mobility";
  if (levelKey === "downhill" || levelKey === "snowboarding") return "skiing";
  if (levelKey === "mtb") return "cycling";
  return abilityFor(levelKey) ? "running" : null;
}
