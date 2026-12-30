"use client";

import { format } from "date-fns";
import { useSyncExternalStore } from "react";

const everyMinute = (notify: () => void) => {
  const t = setInterval(notify, 15_000);
  return () => clearInterval(t);
};
const never = () => () => {};
const minute = () => Math.floor(Date.now() / 60_000);
const none = () => 0;

/** Minutes since midnight, kept current. Null on the server, or when `day` isn't today here. */
export function useNowMinutes(day: string | null): number | null {
  const m = useSyncExternalStore(day ? everyMinute : never, day ? minute : none, none);
  if (!m) return null;
  const now = new Date(m * 60_000);
  return format(now, "yyyy-MM-dd") === day ? now.getHours() * 60 + now.getMinutes() : null;
}
