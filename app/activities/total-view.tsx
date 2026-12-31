"use client";

// ---------------------------------------------------------------------------
// TotalView: everything you've ever added, in one list. The star is for what you want to
// find again: starred ones stay on top, even after they're finished. Tapping a row opens
// its details (edit, history, drop, delete).
// ---------------------------------------------------------------------------

import { useState } from "react";

import { setStarred } from "@/app/actions/activities";
import { TagChipList } from "@/app/_components/tag-chip";
import { BucketTag, TotalList, WhenLine } from "@/app/_components/total-list";
import type { TagMap } from "@/lib/domain/tags";

import { ActivityDetailModal, type ActivityRow } from "./activity-detail-modal";
import { Star } from "./star";

const itemOf = (a: ActivityRow) => ({
  id: a.id,
  name: a.name,
  bucket: a.bucket,
  repeats: a.rhythm.type !== "single",
  starred: a.pinned,
  first: a.is_priority,
});

export function TotalView({
  activities,
  tagMap,
  completedByActivityId = {},
}: {
  activities: ActivityRow[];
  tagMap: TagMap;
  /** activityId → when it was last completed. Only for finished one-time activities. */
  completedByActivityId?: Record<string, string>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  // Stars tapped since the page opened. The row stays where it is until next time.
  const [stars, setStars] = useState<Record<string, boolean>>({});
  const starOn = (a: ActivityRow) => stars[a.id] ?? a.pinned;

  async function star(a: ActivityRow, on: boolean) {
    setStars((s) => ({ ...s, [a.id]: on }));
    const { ok } = await setStarred(a.id, on);
    if (!ok) setStars((s) => ({ ...s, [a.id]: !on }));
  }

  const open = openId === null ? null : (activities.find((a) => a.id === openId) ?? null);

  return (
    <>
      <TotalList
        rows={activities}
        item={itemOf}
        row={(a, tell) => (
          <ActivityLine
            key={a.id}
            activity={a}
            tagMap={tagMap}
            tell={tell}
            completedAt={completedByActivityId[a.id]}
            onOpen={() => setOpenId(a.id)}
            star={<Star on={starOn(a)} name={a.name} onChange={(on) => star(a, on)} />}
          />
        )}
      />
      {open && (
        <ActivityDetailModal
          activity={open}
          tagMap={tagMap}
          star={<Star on={starOn(open)} name={open.name} onChange={(on) => star(open, on)} />}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

function ActivityLine({
  activity: a,
  tagMap,
  tell,
  completedAt,
  onOpen,
  star,
}: {
  activity: ActivityRow;
  tagMap: TagMap;
  tell: boolean;
  completedAt?: string;
  onOpen: () => void;
  star: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 min-w-0 flex-1 touch-manipulation flex-col justify-center py-2 text-left"
      >
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 truncate font-medium">{a.name}</span>
          {tell && <BucketTag bucket={a.bucket} />}
        </span>
        <span suppressHydrationWarning className="w-full truncate text-sm text-zinc-600 dark:text-zinc-400">
          <WhenLine
            bucket={a.bucket}
            rhythm={a.rhythm}
            start={a.start_date}
            end={a.end_date}
            times={a.scheduled_times}
            completedAt={completedAt}
          />
        </span>
        {a.default_skill_tags.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            <TagChipList names={a.default_skill_tags} tags={tagMap} size="xs" />
          </span>
        )}
      </button>
      {star}
    </li>
  );
}
