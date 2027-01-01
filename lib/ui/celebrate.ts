"use client";

// ---------------------------------------------------------------------------
// The theme: what happens when you complete something (user, Dec 31). Confetti is what
// everyone starts with, and it's silent. Fireworks has sound. Plain is how it was before.
// Kept on the device, like light and dark: a phone can have sound when a work computer doesn't.
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";

import { chime, warmUp } from "./chime";
import { colorsFor, fly, piecesFor, standingStill } from "./confetti";

export const THEMES = ["confetti", "fireworks", "plain"] as const;
export type Theme = (typeof THEMES)[number];
/** Anything else, or nothing saved yet, is the default. */
export const themeOf = (raw: unknown): Theme => THEMES.find((t) => t === raw) ?? "confetti";

const KEY = "mission-celebration";
const CHANGED = "mission:celebration-changed";

let unsaved: Theme | null = null;
function read(): Theme {
  try {
    return unsaved ?? themeOf(window.localStorage.getItem(KEY));
  } catch {
    return unsaved ?? "confetti";
  }
}
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGED, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGED, cb);
  };
}
/** Null until the browser says, so nothing looks picked that isn't. */
export const useTheme = (): Theme | null => useSyncExternalStore<Theme | null>(subscribe, read, () => null);
export function setTheme(t: Theme) {
  try {
    window.localStorage.setItem(KEY, t);
    unsaved = null;
  } catch {
    // No storage here (private window): only until the page is closed.
    unsaved = t;
  }
  window.dispatchEvent(new Event(CHANGED));
}

// Where the last tap was, so it starts there.
let tap = { x: 0, y: 0, at: -Infinity };
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (tap = { x: e.clientX, y: e.clientY, at: performance.now() }), { capture: true, passive: true });
  window.addEventListener("click", () => read() === "fireworks" && warmUp(), { capture: true, passive: true });
}

export const ALL_TODAY = "All done for today!";

const IN_A_ROW_MS = 2 * 60_000;
let row = { n: -1, at: -Infinity };

/** Right when something is completed. `big` = the last one of the day, or a goal, with a few words. */
export function celebrate(big?: string) {
  try {
    const theme = read();
    if (theme === "plain") return;
    const now = performance.now();
    const size = { w: window.innerWidth, h: window.innerHeight };
    // A workout is saved a while after the tap, and a keyboard has none.
    const at = now - tap.at < 1500 ? { x: tap.x, y: tap.y } : { x: size.w / 2, y: size.h * 0.6 };
    row = { n: now - row.at < IN_A_ROW_MS ? row.n + 1 : 0, at: now };
    const bits = piecesFor(theme, big !== undefined, at, size, colorsFor(document.documentElement.classList.contains("sleep")));
    fly(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? standingStill(bits) : bits);
    if (theme === "fireworks") chime(big !== undefined, row.n);
    if (big) say(big);
  } catch {
    // Never in the way of what was just completed.
  }
}

function say(words: string) {
  document.querySelector("[data-celebration-words]")?.remove();
  const el = document.createElement("p");
  el.dataset.celebrationWords = "";
  el.role = "status";
  el.textContent = words;
  el.className =
    "celebration-words pointer-events-none fixed inset-x-6 top-[30%] z-[71] mx-auto w-fit max-w-full rounded-2xl bg-zinc-900 px-5 py-3 text-center font-display text-2xl font-semibold text-white shadow-xl dark:bg-zinc-50 dark:text-zinc-900";
  document.body.append(el);
  // As long as its animation (globals.css).
  setTimeout(() => el.remove(), 2800);
}
