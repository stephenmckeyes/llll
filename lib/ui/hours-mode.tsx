"use client";

// Whether calendars show days as a list or by the hour. One choice for every
// calendar (yours, a friend's, a group's), kept in a cookie so the server draws
// the right one first. Switching needs no trip to the server.

import { createContext, useCallback, useContext, useMemo, useState, useTransition } from "react";

import { HOURS_COOKIE } from "./hours-cookie";

const HoursContext = createContext(false);
const SwitchContext = createContext<{ picked: boolean; pending: boolean; pick: (on: boolean) => void }>({
  picked: false,
  pending: false,
  pick: () => {},
});

export function HoursProvider({ initial, children }: { initial: boolean; children: React.ReactNode }) {
  const [hours, setHours] = useState(initial);
  // The button moves at once; the calendar, which can be months long, follows.
  const [picked, setPicked] = useState(initial);
  const [pending, startTransition] = useTransition();
  const pick = useCallback((on: boolean) => {
    setPicked(on);
    document.cookie = `${HOURS_COOKIE}=${on ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => setHours(on));
  }, []);
  const value = useMemo(() => ({ picked, pending, pick }), [picked, pending, pick]);
  return (
    <HoursContext value={hours}>
      <SwitchContext value={value}>{children}</SwitchContext>
    </HoursContext>
  );
}

export const useHours = () => useContext(HoursContext);
export const useHoursSwitch = () => useContext(SwitchContext);
