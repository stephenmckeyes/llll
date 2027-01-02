"use client";

import { useState } from "react";

import { CityPicker } from "@/app/_components/city-picker";
import type { City } from "@/lib/domain/city";

export function CitySettings({ initial }: { initial: City | null }) {
  const [city, setCity] = useState(initial);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">City</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Adventures and invitations are sorted by distance from here. Only you see it, and Mission never asks your phone
        where you are.
      </p>
      {city && <p className="text-lg font-medium">📍 {city.name}</p>}
      <CityPicker city={city} onChange={setCity} bare />
    </section>
  );
}
