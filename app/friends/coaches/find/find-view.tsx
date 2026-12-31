"use client";

// The coaches for one level, with the way back to it. The Coaches tab shows the
// same list without the detour.

import type { CoachDirectoryEntry } from "@/app/actions/coaches";
import { BackButton } from "@/app/_components/back-button";
import type { Specialty } from "@/lib/domain/coach-specialties";

import { CoachDirectory } from "../coach-ui";

export function FindCoachView({
  directory,
  engagedIds,
  acks,
  start,
  back,
}: {
  directory: CoachDirectoryEntry[];
  engagedIds: string[];
  acks: Record<string, number>;
  start: Specialty | null;
  back: { href: string; name: string };
}) {
  return (
    <main className="trail-top mx-auto flex h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto bg-white p-6 dark:bg-zinc-950">
      <BackButton href={back.href} label={back.name} />
      <h1 className="text-3xl font-semibold tracking-tight">Find a coach</h1>
      <CoachDirectory directory={directory} engagedIds={engagedIds} acks={acks} start={start} />
    </main>
  );
}
