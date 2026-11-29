"use client";

// ---------------------------------------------------------------------------
// Saved location — a single location "stamp" the user chose to share
// (their device position at one moment, or a spot picked on the map), kept
// so Invitations keeps using it until they change it.
//
// Privacy rules:
// - Mission never watches/re-reads the device location in the background.
//   The device is only asked when the user taps "Use my location"; a saved
//   stamp is re-used as-is, never refreshed automatically.
// - The stamp lives in this browser's localStorage only (never the server);
//   it's sent with an individual invitations query, like any one-off stamp.
// - Remembering is opt-in: the first stamp asks (RememberLocationPrompt), and
//   Settings → Location can turn it on/off or clear it. Pref states:
//     null  — not asked yet
//     "yes" — remember stamps
//     "no"  — use each stamp for that visit only
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";

const PREF_KEY = "mission-remember-location";
const POINT_KEY = "mission-saved-location";
const CHANGE_EVENT = "mission:saved-location-changed";
// Keys from the earlier (pre-consent) behavior — cleared on first use.
const LEGACY_KEYS = ["mission.invitations.useLocation", "mission.invitations.pickedPoint"];

export type RememberPref = "yes" | "no" | null;
export type LocationSource = "device" | "map";
export type SavedLocation = {
  lat: number;
  lng: number;
  label: string | null;
  source: LocationSource;
};

function clearLegacy() {
  try {
    for (const k of LEGACY_KEYS) window.localStorage.removeItem(k);
  } catch {}
}

function readPref(): RememberPref {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(PREF_KEY);
    return v === "yes" || v === "no" ? v : null;
  } catch {
    return null;
  }
}

// useSyncExternalStore needs a stable snapshot: re-parse only when the raw
// string changes.
let cachedRaw: string | null = null;
let cachedPoint: SavedLocation | null = null;
function parsePoint(raw: string | null): SavedLocation | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!Number.isFinite(v?.lat) || !Number.isFinite(v?.lng)) return null;
    return {
      lat: v.lat,
      lng: v.lng,
      label: typeof v.label === "string" ? v.label : null,
      source: v.source === "device" ? "device" : "map",
    };
  } catch {
    return null;
  }
}
function readPoint(): SavedLocation | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(POINT_KEY);
  } catch {}
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedPoint = parsePoint(raw);
  }
  return cachedPoint;
}

function subscribe(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === PREF_KEY || e.key === POINT_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, cb);
  };
}

function notify() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useRememberLocationPref(): RememberPref {
  return useSyncExternalStore(subscribe, readPref, () => null);
}

export function useSavedLocation(): SavedLocation | null {
  return useSyncExternalStore(subscribe, readPoint, () => null);
}

/** Read once (outside React), e.g. on mount. Only returns a point when
 *  remembering is on. */
export function getSavedLocation(): SavedLocation | null {
  if (typeof window === "undefined") return null;
  clearLegacy();
  return readPref() === "yes" ? readPoint() : null;
}

export function getRememberLocationPref(): RememberPref {
  return readPref();
}

/** Turning remembering off also forgets the saved stamp. */
export function setRememberLocationPref(v: "yes" | "no") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREF_KEY, v);
    if (v === "no") window.localStorage.removeItem(POINT_KEY);
  } catch {}
  notify();
}

export function saveLocation(p: SavedLocation) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(POINT_KEY, JSON.stringify(p));
  } catch {}
  notify();
}

export function clearSavedLocation() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(POINT_KEY);
  } catch {}
  notify();
}
