import type { Adventure } from "@/lib/domain/adventures";
import type { WorkoutPlan } from "@/lib/domain/entries";
import { hasLevel } from "@/lib/domain/levels";
import { outingWorkout, triWorkout } from "@/lib/domain/mission";
import { isTri } from "@/lib/domain/races";

/** Hikes, runs and rides go on the calendar as a workout with the distance and climb
 *  filled in, so completing one only asks for the time. */
export function adventureWorkout(a: Pick<Adventure, "category" | "distanceKm" | "elevationGainM" | "estDurationMinutes" | "races">, distUnit: "km" | "mi"): WorkoutPlan | undefined {
  // A race with several distances could be any of them.
  const [race] = a.races;
  if (a.races.length > 1) return undefined;
  if (race && isTri(race)) return triWorkout(race, distUnit);
  if (!hasLevel(a.category) || !a.distanceKm) return undefined;
  if ((a.estDurationMinutes ?? 0) > 1440) return undefined; // one entry per day wouldn't fit
  return outingWorkout(a.category, { distanceM: a.distanceKm * 1000, climbM: a.elevationGainM }, distUnit);
}
