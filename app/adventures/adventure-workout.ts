import type { Adventure } from "@/lib/domain/adventures";
import { CARDIO_NAME } from "@/app/_components/cardio-fields";
import { newEntryId, type WorkoutPlan } from "@/lib/domain/entries";
import { hasLevel } from "@/lib/domain/levels";

/** Hikes, runs and rides go on the calendar as a workout with the distance and climb
 *  filled in, so completing one only asks for the time. */
export function adventureWorkout(a: Pick<Adventure, "category" | "distanceKm" | "elevationGainM" | "estDurationMinutes">, distUnit: "km" | "mi"): WorkoutPlan | undefined {
  if (!hasLevel(a.category) || !a.distanceKm) return undefined;
  if ((a.estDurationMinutes ?? 0) > 1440) return undefined; // one entry per day wouldn't fit
  return {
    unit: distUnit === "mi" ? "lb" : "kg",
    distUnit,
    exercises: [
      {
        id: newEntryId("x"),
        name: CARDIO_NAME[a.category],
        sets: 1,
        target: null,
        measure: "reps",
        weight: null,
        restSec: 0,
        type: a.category,
        distanceM: a.distanceKm * 1000,
        climbM: a.elevationGainM,
        packKg: null,
      },
    ],
  };
}
