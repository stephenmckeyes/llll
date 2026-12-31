"use client";

// Someone's own levels, one row each. The unit (km or miles) is kept in the browser.

import type { Lifts } from "@/lib/domain/abilities";
import type { LevelResult } from "@/lib/domain/levels";
import type { MySteps } from "@/lib/domain/steps";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { FavoriteRow } from "./favorite-row";
import { rowList } from "./level-row";

export function LevelList({ keys, ...levels }: { keys: string[]; results: LevelResult[]; lifts: Lifts; steps: MySteps; todayStr: string }) {
  const unit = useDistanceUnit();
  return (
    <ul className={`${rowList} shrink-0`}>
      {keys.map((key) => (
        <FavoriteRow key={key} levelKey={key} {...levels} unit={unit} />
      ))}
    </ul>
  );
}
