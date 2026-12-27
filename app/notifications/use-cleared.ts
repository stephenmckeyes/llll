"use client";

// Ids you've cleared from a notifications list, remembered in this browser.
// `cleared` is null while the server renders, before the browser's list is known.

import { useMemo, useSyncExternalStore } from "react";

const EVENT = "mission-cleared-changed";

function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function parse(raw: string): Set<string> {
  try {
    const list = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useCleared(key: string) {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const cleared = useMemo(() => (raw === null ? null : parse(raw)), [raw]);
  function clear(ids: Iterable<string>) {
    try {
      window.localStorage.setItem(key, JSON.stringify([...parse(read(key)), ...ids]));
    } catch {
      // Private mode: best effort.
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return { cleared, clear };
}
