// What a coach coaches, and which of those a page under /levels leads to.
// Keys are also checked in the database (migrations 0117 + 0121).

import { abilityFor } from "./abilities";
import { healthFor } from "./health";
import { isSkillKey, skillFor } from "./levels";
import { stepSkillFor } from "./steps";
import { areaFor, liftFor } from "./strength";

export const SPECIALTIES = [
  { key: "running", name: "Running" },
  { key: "hiking", name: "Hiking" },
  { key: "cycling", name: "Cycling" },
  { key: "swimming", name: "Swimming" },
  { key: "skiing", name: "Skiing" },
  { key: "climbing", name: "Climbing" },
  { key: "strength", name: "Strength" },
  { key: "mobility", name: "Mobility & balance" },
  { key: "sleep", name: "Sleep" },
  { key: "nutrition", name: "Nutrition" },
] as const;
export type Specialty = (typeof SPECIALTIES)[number]["key"];

export const isSpecialty = (v: unknown): v is Specialty => SPECIALTIES.some((s) => s.key === v);
export const specialtyName = (key: Specialty): string => SPECIALTIES.find((s) => s.key === key)!.name;

/** The name of a page under /levels, or null when there is none. */
export const levelName = (key: string): string | null =>
  (isSkillKey(key) ? skillFor(key) : (abilityFor(key) ?? healthFor(key) ?? areaFor(key) ?? liftFor(key) ?? stepSkillFor(key)))?.name ?? null;

/** Anything with its own level can be starred; sleep and nutrition are always on the first page. */
export const canFavorite = (key: string): boolean => levelName(key) !== null && !healthFor(key);

/** The coaches a level page leads to. */
export function specialtyOf(levelKey: string): Specialty | null {
  if (isSpecialty(levelKey)) return levelKey;
  if (isSkillKey(levelKey)) return "running"; // the other sports matched above
  if (areaFor(levelKey) || liftFor(levelKey) || levelKey === "muscular") return "strength";
  if (levelKey === "balance") return "mobility";
  return abilityFor(levelKey) ? "running" : null;
}
