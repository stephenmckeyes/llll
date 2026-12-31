"use client";

import { setWeeklyAdventure } from "@/app/actions/weekly-adventure";

import { SwitchList } from "../switch-list";

const ROWS = [
  {
    id: "adventure",
    title: "One adventure a week",
    hint: "At the end of each weekly review: a place near your city, at your level or one to work toward.",
  },
];

export function WeeklyAdventureSwitch({ on }: { on: boolean }) {
  return <SwitchList rows={ROWS} initialOn={on ? ["adventure"] : []} save={(next) => setWeeklyAdventure(next.length > 0)} />;
}
