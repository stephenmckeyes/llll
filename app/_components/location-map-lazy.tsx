"use client";

// Client-only wrapper: Leaflet needs `window`, so the map never server-renders.
import dynamic from "next/dynamic";

export const LocationMapLazy = dynamic(() => import("./location-map"), {
  ssr: false,
  loading: () => (
    <div className="h-[180px] w-full shrink-0 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />
  ),
});
