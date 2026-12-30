"use client";

// ---------------------------------------------------------------------------
// SwipeNav — wraps content and fires prev/next on a horizontal swipe. Swipe
// RIGHT (finger left→right) = previous; swipe LEFT = next.
//
// We never preventDefault, so vertical scrolling is untouched — a gesture
// only counts when it's clearly horizontal (dominates the vertical drift and
// clears a small threshold). A real swipe moves far enough that the browser
// suppresses the trailing click, so tapping a day cell inside still works.
// ---------------------------------------------------------------------------

import { useRef, type ReactNode } from "react";

// Minimum horizontal travel (px) to count as a swipe.
const SWIPE_MIN_X = 50;

export function SwipeNav({
  onPrev,
  onNext,
  className,
  children,
}: {
  /** Called on a swipe RIGHT. */
  onPrev: () => void;
  /** Called on a swipe LEFT. */
  onNext: () => void;
  className?: string;
  children: ReactNode;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      className={className}
      onTouchStart={(e) => {
        const t = e.changedTouches[0];
        start.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const s = start.current;
        start.current = null;
        if (!s) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - s.x;
        const dy = t.clientY - s.y;
        // Ignore taps and mostly-vertical (scroll) gestures.
        if (Math.abs(dx) < SWIPE_MIN_X || Math.abs(dx) <= Math.abs(dy)) return;
        if (dx < 0) onNext();
        else onPrev();
      }}
    >
      {children}
    </div>
  );
}
