"use client";

// ---------------------------------------------------------------------------
// The boxes for one run, hike, ride, swim or ski: distance, time, and where they
// matter climb and pack.
// Used by the workout builder (planning: no time), a workout session, editing a
// logged one, /levels, and marking an adventure done.
// ---------------------------------------------------------------------------

import { distUnitOf, hasClimb, type CardioDraft, type CardioType, type DistUnit } from "@/lib/domain/cardio";

export const CARDIO_NAME: Record<CardioType, string> = { run: "Run", hike: "Hike", bike: "Ride", swim: "Swim", ski: "Ski" };

const box =
  "rounded-md border border-zinc-300 bg-white px-1.5 py-1.5 text-center text-sm dark:border-zinc-700 dark:bg-zinc-900";

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] text-zinc-500">{label}</span>
      <div className="flex items-center gap-1 text-xs text-zinc-500">{children}</div>
    </div>
  );
}

export function TimeBoxes({
  value,
  onChange,
  label = "Time",
}: {
  label?: string;
  value: Pick<CardioDraft, "h" | "m" | "s">;
  onChange: (v: Pick<CardioDraft, "h" | "m" | "s">) => void;
}) {
  return (
    <Labeled label={label}>
      {(["h", "m", "s"] as const).map((k) => (
        <span key={k} className="inline-flex items-center gap-0.5">
          <input
            value={value[k]}
            onChange={(e) => onChange({ h: value.h, m: value.m, s: value.s, [k]: e.target.value })}
            inputMode="numeric"
            maxLength={4}
            aria-label={k === "h" ? "Hours" : k === "m" ? "Minutes" : "Seconds"}
            className={`${box} w-10`}
          />
          {k}
        </span>
      ))}
    </Labeled>
  );
}

export function CardioFields({
  type,
  value,
  onChange,
  distUnit,
  weightUnit,
  planning = false,
}: {
  type: CardioType;
  value: CardioDraft;
  onChange: (v: CardioDraft) => void;
  distUnit: DistUnit;
  weightUnit: "kg" | "lb";
  /** A plan has no time yet. */
  planning?: boolean;
}) {
  const field = (key: "dist" | "climb" | "pack", label: string, unit: string) => (
    <Labeled label={label}>
      <input
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        inputMode="decimal"
        maxLength={8}
        aria-label={`${label} in ${unit}`}
        className={`${box} w-16`}
      />
      {unit}
    </Labeled>
  );
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        {field("dist", "Distance", distUnitOf(distUnit, type).name)}
        {!planning && <TimeBoxes value={value} onChange={(t) => onChange({ ...value, ...t })} />}
        {hasClimb(type) && field("climb", "Climb", distUnit === "mi" ? "ft" : "m")}
        {type === "hike" && field("pack", "Pack", weightUnit)}
      </div>
      {type === "hike" && value.pack.trim() !== "" && (
        <p className="text-[11px] text-zinc-500">Keep it under 40% of your body weight.</p>
      )}
    </div>
  );
}
