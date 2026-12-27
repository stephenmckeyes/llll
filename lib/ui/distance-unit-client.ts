"use client";

// km / mi preference, per browser; miles by default where people use them. Shared by Adventures, Levels and workouts.

import { useSyncExternalStore } from "react";

import type { DistUnit } from "@/lib/domain/cardio";

const KEY = "mission-distance-unit";
const EVENT = "mission-distance-unit-changed";

export function readDistanceUnit(): DistUnit {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "mi" || saved === "km") return saved;
    return /-(US|GB|LR)$/i.test(navigator.language) ? "mi" : "km";
  } catch {
    return "km";
  }
}

export function writeDistanceUnit(u: DistUnit) {
  try {
    localStorage.setItem(KEY, u);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useDistanceUnit(): DistUnit {
  return useSyncExternalStore(subscribe, readDistanceUnit, () => "km" as const);
}
