"use client";

// ---------------------------------------------------------------------------
// FriendView — read-only window into ONE friend's shared rhythms, with the
// same three surfaces as your own dashboard:
//   - Total    : search and filter (TotalList) + Copy to my schedule.
//   - Calendar : Day / Week / Month / Year (FriendCalendar).
//   - Grid     : Week / Month / Total + tag filter (FriendGrid, real GridTable).
//
// Everything is read-only — there are no mutation controls anywhere; the
// data comes only from the SECURITY DEFINER RPCs that return what this
// friend shared with you. "Copy to my schedule" creates YOUR own activity.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";

import type { SharedActivity, SharedInstance } from "@/app/actions/sharing";
import type { StreakMode } from "@/lib/domain/streak";
import type { TagMap } from "@/lib/domain/tags";

import { TagChipList } from "@/app/_components/tag-chip";
import { BucketTag, TotalList, WhenLine } from "@/app/_components/total-list";

import { CopyShareModal } from "../copy-share-modal";
import { FriendCalendar } from "./friend-calendar";
import { FriendGrid } from "./friend-grid";
import { RemindersButton } from "./reminders-button";
import type { Occurrence } from "./shared-data";
import { shareBucket } from "./share-bucket";
import { SharedActivityModal } from "./shared-activity-modal";

type ViewKind = "total" | "calendar" | "grid";

/** activityId → which reminder cadences the viewer has enabled. */
export type WatchMap = Record<
  string,
  { notifyEach: boolean; notifyDaily: boolean; notifyWeekly: boolean }
>;

const NO_WATCH = {
  notifyEach: false,
  notifyDaily: false,
  notifyWeekly: false,
};

export function FriendView({
  friendId,
  friendName,
  shares,
  instances,
  todayStr,
  tagMap,
  watchMap,
  initialView = "total",
  highlightId = null,
  streakMode,
  streakGoal,
  showStats,
  statsAccuracy,
}: {
  friendId: string;
  friendName: string;
  shares: SharedActivity[];
  instances: SharedInstance[];
  todayStr: string;
  tagMap: TagMap;
  watchMap: WatchMap;
  /** Tab to open on load (from a deep link). */
  initialView?: ViewKind;
  /** Activity to flash in the grid (from a reminder notification link). */
  highlightId?: string | null;
  /** Viewer's global streak display preference (applied to the friend grid). */
  streakMode: StreakMode;
  streakGoal: number | null;
  showStats: boolean;
  statsAccuracy: boolean;
}) {
  const [view, setView] = useState<ViewKind>(initialView);
  const [copying, setCopying] = useState<SharedActivity | null>(null);
  // The open detail: which activity + which specific occurrence (or null for
  // a rhythm-level open from the Total list).
  const [detail, setDetail] = useState<{
    activityId: string;
    occurrence: Occurrence | null;
  } | null>(null);

  const sharesById = useMemo(
    () => new Map(shares.map((s) => [s.activityId, s])),
    [shares]
  );
  const openShare = detail ? sharesById.get(detail.activityId) ?? null : null;

  const onOpenActivity = (activityId: string, occurrence: Occurrence | null) =>
    setDetail({ activityId, occurrence });

  if (shares.length === 0) {
    return (
      <p className="rounded-xl bg-zinc-50 p-8 text-center text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
        {friendName} hasn&rsquo;t shared anything with you yet.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Read-only section tabs — laid out like the personal dashboard:
          Calendar (left) · Grid (middle) · Total (right). Total is the
          default selection when you open a friend's profile. */}
      <nav className="flex gap-1 rounded-md border border-zinc-200 p-0.5 dark:border-zinc-800">
        {(
          [
            ["calendar", "Calendar"],
            ["grid", "Streaks"],
            ["total", "Total"],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setView(val)}
            className={`flex flex-1 items-center justify-center rounded px-3 py-1 text-center text-sm font-semibold transition-colors ${
              view === val
                ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {view === "total" && (
        <TotalReadOnly
          shares={shares}
          tagMap={tagMap}
          watchMap={watchMap}
          onCopy={(s) => setCopying(s)}
          onOpenActivity={onOpenActivity}
        />
      )}
      {view === "calendar" && (
        <FriendCalendar
          shares={shares}
          instances={instances}
          todayStr={todayStr}
          tagMap={tagMap}
          onOpenActivity={onOpenActivity}
        />
      )}
      {view === "grid" && (
        <FriendGrid
          friendId={friendId}
          shares={shares}
          instances={instances}
          todayStr={todayStr}
          tagMap={tagMap}
          highlightId={highlightId}
          onOpenActivity={onOpenActivity}
          streakMode={streakMode}
          streakGoal={streakGoal}
          showStats={showStats}
          statsAccuracy={statsAccuracy}
        />
      )}

      {openShare && detail && (
        <SharedActivityModal
          share={openShare}
          friendId={friendId}
          tagMap={tagMap}
          watch={watchMap[openShare.activityId] ?? NO_WATCH}
          occurrence={detail.occurrence}
          onCopy={(s) => setCopying(s)}
          onClose={() => setDetail(null)}
        />
      )}

      {copying && (
        <CopyShareModal
          shared={copying}
          tagMap={tagMap}
          onClose={() => setCopying(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Total: the same list as your own Total View, read-only, with Copy instead of the star.
// ---------------------------------------------------------------------------

const itemOf = (s: SharedActivity) => ({
  id: s.shareId,
  name: s.name,
  bucket: shareBucket(s),
  repeats: s.rhythm.type !== "single",
});

export function TotalReadOnly({
  shares,
  tagMap,
  watchMap,
  onCopy,
  onOpenActivity,
}: {
  shares: SharedActivity[];
  tagMap: TagMap;
  /** Friend view: reminder cadences the viewer enabled. Omit (community) to
   *  hide the per-card Reminders button. */
  watchMap?: WatchMap;
  /** Friend view: "Copy to my schedule". Omit (community) to hide Copy. */
  onCopy?: (s: SharedActivity) => void;
  /** Open the rhythm-level detail. Omit (community, which has no rhythm
   *  detail modal) to make rows non-clickable. */
  onOpenActivity?: (activityId: string, occurrence: Occurrence | null) => void;
}) {
  return (
    <TotalList
      rows={shares}
      item={itemOf}
      row={(s, tell) => (
        <ShareCard
          key={s.shareId}
          share={s}
          tagMap={tagMap}
          tell={tell}
          watch={watchMap ? (watchMap[s.activityId] ?? NO_WATCH) : undefined}
          onCopy={onCopy}
          onOpenActivity={onOpenActivity}
        />
      )}
    />
  );
}

function ShareCard({
  share,
  tagMap,
  tell,
  watch,
  onCopy,
  onOpenActivity,
}: {
  share: SharedActivity;
  tagMap: TagMap;
  /** Say where it went: the filter doesn't. */
  tell: boolean;
  watch?: { notifyEach: boolean; notifyDaily: boolean; notifyWeekly: boolean };
  onCopy?: (s: SharedActivity) => void;
  onOpenActivity?: (activityId: string, occurrence: Occurrence | null) => void;
}) {
  const archived = share.archivedAt !== null;
  const bucket = shareBucket(share);
  // Info area: a button when there's a detail to open (friend view), a plain
  // div otherwise (community — no rhythm-level detail modal).
  const InfoTag = onOpenActivity ? "button" : "div";
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
      {/* Tap the info area to open the read-only detail (with notes). Reply
          to a SPECIFIC occurrence lives in the Calendar/Grid; the Total card
          opens the rhythm-level detail (no occurrence → no Reply). */}
      <InfoTag
        type={onOpenActivity ? "button" : undefined}
        onClick={
          onOpenActivity ? () => onOpenActivity(share.activityId, null) : undefined
        }
        className={`min-w-0 text-left ${onOpenActivity ? "cursor-pointer" : ""}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{share.name}</span>
          {tell && <BucketTag bucket={bucket} />}
          {bucket === "active" && !share.shareProgress && <Badge label="Template only" />}
        </div>
        <p suppressHydrationWarning className="mt-0.5 truncate text-sm text-zinc-600 dark:text-zinc-400">
          <WhenLine
            bucket={bucket}
            rhythm={share.rhythm}
            start={share.startDate}
            end={share.endDate}
            times={share.scheduledTimes}
          />
        </p>
        {share.defaultSkillTags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            <TagChipList
              names={share.defaultSkillTags}
              tags={tagMap}
              size="xs"
            />
          </div>
        )}
      </InfoTag>
      {(onCopy || (watch && !archived && share.shareProgress)) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {/* Reply lives on a specific occurrence (Calendar/Grid), not the
              whole rhythm — so the Total card has no Reply button. */}
          {/* Reminders only make sense when the owner shares progress (the
              watch RLS enforces it too); archived/template-only shares have
              no progress to nudge about. Community Total omits watch → hidden. */}
          {watch && !archived && share.shareProgress && (
            <RemindersButton
              activityId={share.activityId}
              activityName={share.name}
              initial={watch}
            />
          )}
          {/* Community Total omits onCopy → no Copy button. */}
          {onCopy && (
            <button
              type="button"
              onClick={() => onCopy(share)}
              className="touch-manipulation rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Copy to my schedule
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Badge({ label }: { label: string }) {
  return (
    <span className="shrink-0 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
      {label}
    </span>
  );
}
