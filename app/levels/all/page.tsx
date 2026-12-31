// /levels/all: every level someone has or starred, from the first Levels page's "All your levels".

import { BackButton } from "@/app/_components/back-button";
import { TopButtons } from "@/app/_components/top-buttons";

import { AreasBar } from "../areas-bar";
import { readLevels } from "../data";
import { LevelList } from "../level-list";

export default async function AllLevelsPage() {
  const { areas, mine, ...levels } = await readLevels();
  return (
    <main className="trail-top mx-auto flex h-full w-full max-w-2xl flex-col bg-white px-6 pt-6 dark:bg-zinc-950">
      <div className="flex shrink-0 items-center justify-between gap-3 pb-4">
        <BackButton href="/levels" label="Levels" />
        <TopButtons />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">All your levels</h1>
        {mine.length > 0 ? (
          <LevelList keys={mine} {...levels} />
        ) : (
          <p className="text-zinc-600 dark:text-zinc-400">
            None yet. Do a run, a hike or a lifting workout on your calendar and it shows up here.
          </p>
        )}
      </div>
      <div className="-mx-6 shrink-0 border-t border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        <AreasBar areas={areas} />
      </div>
    </main>
  );
}
