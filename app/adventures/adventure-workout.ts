import type { Adventure } from "@/lib/domain/adventures";
import type { WorkoutPlan } from "@/lib/domain/entries";
import { hasLevel } from "@/lib/domain/levels";
import { outingWorkout } from "@/lib/domain/mission";

/** Hikes, runs and rides go on the calendar as a workout with the distance and climb
 *  filled in, so completing one only asks for the time. */
export function adventureWorkout(a: Pick<Adventure, "category" | "distanceKm" | "elevationGainM" | "estDurationMinutes">, distUnit: "km" | "mi"): WorkoutPlan | undefined {
  if (!hasLevel(a.category) || !a.distanceKm) return undefined;
  if ((a.estDurationMinutes ?? 0) > 1440) return undefined; // one entry per day wouldn't fit
  return outingWorkout(a.category, { distanceM: a.distanceKm * 1000, climbM: a.elevationGainM }, distUnit);
}
