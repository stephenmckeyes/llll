// What the first Levels page and "All your levels" both show, read once for each.

import { getHealth } from "@/app/actions/health";
import { getMyCertificates, getMySteps } from "@/app/actions/kit";
import { getFavoriteSkills, getMyLevelResults } from "@/app/actions/levels";
import { getMyLifts } from "@/app/actions/strength";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { planResult } from "@/lib/data/foods";
import { fitness } from "@/lib/domain/abilities";
import { lastDays } from "@/lib/domain/health";
import { toRenew } from "@/lib/domain/kit";
import { myLevelKeys } from "@/lib/domain/my-levels";
import { sleepStatus } from "@/lib/domain/sleep";
import { STEP_SKILLS } from "@/lib/domain/steps";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";

import type { Area } from "./areas-bar";

export async function readLevels() {
  const { profile } = await requireOnboardedUser();
  const todayStr = todayInTimeZone((profile as { timezone?: string | null }).timezone);
  const [results, lifts, favorites, health, steps, certificates] = await Promise.all([
    getMyLevelResults(),
    getMyLifts(),
    getFavoriteSkills(),
    getHealth(todayStr),
    getMySteps(),
    getMyCertificates(),
  ]);
  const nutrition = planResult(health.plan, health.followed, todayStr);
  const sleep = sleepStatus(health.logs, health.target, todayStr);
  const slept = health.logs.some((l) => l.day === todayStr && (l.asleep || l.tapped?.up != null));
  // Only for someone who fills it in.
  const yesterday = lastDays(todayStr, 2)[0];
  const askFood = health.foodDays.length > 0 && !health.foodDays.some((d) => d.day >= yesterday);
  const renew = toRenew(certificates, todayStr).length;
  const earned = fitness(results, lifts, todayStr).all.filter((x) => x.s).length;
  const skills = STEP_SKILLS.filter((s) => steps[s.key]).length + certificates.length;
  const areas: Area[] = [
    {
      href: "/levels/sleep",
      emoji: "😴",
      name: "Sleep",
      now: !health.target ? "Set a bedtime" : !slept ? "Log last night" : sleep?.nights ? `${sleep.onTarget} of ${sleep.nights} nights` : "Started",
      waiting: !!health.target && !slept,
    },
    {
      href: "/levels/nutrition",
      emoji: "🥦",
      name: "Nutrition",
      now: askFood ? "How was it?" : nutrition ? `Level ${nutrition.now}` : "Rate your food",
      waiting: askFood,
    },
    { href: "/levels/fitness", emoji: "💪", name: "Fitness", now: earned ? `${earned} level${earned === 1 ? "" : "s"}` : "None yet" },
    {
      href: "/levels/skills",
      emoji: "🎯",
      name: "Skills & certs",
      now: renew ? `${renew} to renew` : skills ? `${skills} so far` : "None yet",
      waiting: renew > 0,
    },
  ];
  return { todayStr, results, lifts, steps, areas, mine: myLevelKeys({ results, lifts, favorites, steps, todayStr }) };
}
