"use client";

import { useLayoutEffect, type RefObject } from "react";

/** Open a scrolling list at one of its sections, and keep it there while the page
 *  settles, until the person scrolls. `key` changes when it should land again. */
export function useLandOn(list: RefObject<HTMLElement | null>, selector: string, key: string) {
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    let theirs = false;
    const land = () => {
      const to = el.querySelector<HTMLElement>(selector);
      if (theirs || !to) return;
      void el.offsetHeight; // iPhones ignore a scroll on a list they haven't drawn yet.
      el.scrollTo({ top: el.scrollTop + to.getBoundingClientRect().top - el.getBoundingClientRect().top });
    };
    const take = () => {
      theirs = true;
    };
    const events = ["touchstart", "wheel", "pointerdown", "keydown"] as const;
    for (const e of events) el.addEventListener(e, take, { passive: true });
    land();
    const frame = requestAnimationFrame(land);
    const watch = new ResizeObserver(land);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    const stop = setTimeout(() => watch.disconnect(), 3000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(stop);
      watch.disconnect();
      for (const e of events) el.removeEventListener(e, take);
    };
  }, [list, selector, key]);
}
