"use client";

// A bar across the top of the screen while the next page is on its way, for taps
// on things too small to hold a spinner of their own.

import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";

export function LoadingBar() {
  return (
    <span
      role="progressbar"
      aria-label="Loading"
      className="loading-bar pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-50 h-1"
    />
  );
}

/** Goes inside a <Link>. */
export function LinkLoadingBar() {
  return useLinkStatus().pending ? <LoadingBar /> : null;
}

/** `router.push` that says when it's still going. Show `<LoadingBar />` while `going`. */
export function useGo(): [going: boolean, go: (href: string) => void] {
  const router = useRouter();
  const [going, start] = useTransition();
  return [going, useCallback((href: string) => start(() => router.push(href)), [router])];
}
