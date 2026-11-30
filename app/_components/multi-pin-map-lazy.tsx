"use client";

// Client-only wrapper: Leaflet needs `window`, so the map never server-renders.
import dynamic from "next/dynamic";

export const MultiPinMapLazy = dynamic(() => import("./multi-pin-map"), {
  ssr: false,
  loading: () => (
    <div className="h-[420px] w-full shrink-0 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />
  ),
});
