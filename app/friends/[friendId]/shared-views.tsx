"use client";

// Which part of a friend's or a group's calendar is showing, and the bar at the bottom
// that changes it: the same bar as your own, on one page instead of by address.

import { useState } from "react";

import type { BarPage } from "@/app/_components/section-menu";
import { ViewBar, type CalendarView } from "@/app/_components/view-bar";
import type { StreaksRange } from "@/lib/domain/streaks-range";

export function useSharedViews(todayStr: string, first: BarPage, firstRange: StreaksRange = "week") {
  const [page, setPage] = useState<BarPage>(first);
  const [sub, setSub] = useState<CalendarView>("day");
  const [range, setRange] = useState<StreaksRange>(firstRange);
  const bar = (
    <ViewBar
      page={page}
      current={page === "grid" ? range : page === "calendar" ? sub : null}
      date={todayStr}
      onView={(v) => {
        if (page === "grid") {
          if (v !== "year") setRange(v);
        } else if (v !== "custom") {
          setSub(v);
          setPage("calendar");
        }
      }}
      onPage={setPage}
    />
  );
  return { page, sub, setSub, range, setRange, bar };
}
