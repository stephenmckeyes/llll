"use client";

// ---------------------------------------------------------------------------
// Activity-details modal. Opened by tapping a Day-view row. Shows the
// activity in full (no truncation) with a sticky bottom action bar.
//
// Edit opens the edit page (/activities/[id]/edit), which can change just this
// day or every one.
//
// Closes on: outside click, Escape, or the explicit ×.
// ---------------------------------------------------------------------------

import { TAGS_ON } from "@/lib/domain/tags";
import { LoggedEntries, StructuredCompleteModal } from "@/app/_components/entry-modals";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import {
  archiveActivity,
  completeInstance,
  missInstance,
  unlabelInstance,
} from "@/app/actions/activities";
import { DropChoiceModal } from "./drop-choice-modal";
import {
  summarizeDateRange,
  summarizeRhythm,
  summarizeScheduledTimes,
} from "@/lib/domain/rhythm-summary";
import type { TagMap } from "@/lib/domain/tags";

import { normalizeReminder } from "@/lib/validators/reminder";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { ALL_TODAY, celebrate } from "@/lib/ui/celebrate";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { dispatchInstanceResolved } from "@/lib/ui/instance-resolved-event";


import { ActivityHistoryModal } from "./activity-history-modal";
import { CommentModal } from "./comment-modal";
import type { DayInstance } from "./day-list";
import { editHref } from "@/lib/ui/edit-href";
import { formatReminder } from "./reminders-field";
import { Linked } from "./linked";
import { ShareActivity } from "./share-activity";
import { TagChipList } from "./tag-chip";
import { confirmEarly } from "@/lib/ui/confirm-early";

export function ActivityModal({
  instance,
  todayStr,
  onClose,
  tagMap,
  lastToday,
}: {
  instance: DayInstance;
  todayStr: string;
  onClose: () => void;
  /** Per-user tag-name → color lookup. Drives both the details-mode
   *  TagChipList and the edit-mode TagPicker. Pass `{}` if you have
   *  none — chips fall back to gray. */
  tagMap: TagMap;
  /** Everything else today is done already. */
  lastToday?: boolean;
}) {
  const router = useRouter();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Form / Workout activities (0092): Complete opens the form / session.
  const [entryOpen, setEntryOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const activity = instance.activity;
  const isSingle = activity.rhythm.type === "single";

  // Effective per-occurrence values — an "Edit activity" override on
  // THIS instance wins over the series (activity) value.
  const effectiveName = instance.overrideName ?? activity.name;

  // Escape closes in any mode. Per user request, edit modes use the same
  // dismiss-on-outside-click as the details view; explicit Cancel buttons
  // are still available inside the form.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Body scroll-lock while open. Uses the ref-counted helper so
  // nested modals (e.g. Activity → History) don't leave the body
  // stuck at overflow:hidden when they unmount out of order.
  useBodyScrollLock();

  // Past-due-pending = "Unlabeled" for the chip's optimistic
  // decrement. Future-scheduled rows are never unlabeled, so resolving
  // one shouldn't tick the chip down.
  const isCurrentlyUnlabeled = instance.scheduled_for < todayStr;

  /** Not for one of several: that's only part of it. */
  function cheer() {
    const target = activity.rhythm.type === "frequency" ? activity.rhythm.count : activity.scheduled_times.length;
    if (instance.completionCount + 1 >= target) celebrate(lastToday ? ALL_TODAY : undefined);
  }

  function handleComplete() {
    if (instance.scheduled_for > todayStr) {
      const ok = confirmEarly(instance.scheduled_for, "done");
      if (!ok) return;
    }
    if (activity.entry_kind) {
      setEntryOpen(true);
      return;
    }
    cheer();
    onClose();
    if (isCurrentlyUnlabeled) {
      dispatchInstanceResolved({ instanceId: instance.id, wasUnlabeled: true });
    }
    startTransition(async () => {
      await completeInstance(instance.id);
      // The action no longer revalidates (so the Day view stays instant).
      // The modal is the entry point for the Grid / Week / Month views,
      // whose cells DON'T optimistically update — so refresh here to pull
      // the new status into those surfaces. router.refresh() is a
      // background transition; the modal has already closed.
      router.refresh();
    });
  }

  function handleMissed() {
    if (instance.scheduled_for > todayStr) {
      const ok = confirmEarly(instance.scheduled_for, "missed");
      if (!ok) return;
    }
    onClose();
    if (isCurrentlyUnlabeled) {
      dispatchInstanceResolved({ instanceId: instance.id, wasUnlabeled: true });
    }
    startTransition(async () => {
      await missInstance(instance.id);
      router.refresh();
    });
  }

  function handleUnlabel() {
    // Revert an accidental complete/missed back to pending.
    onClose();
    startTransition(async () => {
      await unlabelInstance(instance.id);
      router.refresh();
    });
  }

  const [opening, startOpening] = useTransition();
  function openEdit() {
    startOpening(() => router.push(editHref(activity.id, instance)));
  }

  // Drop → choose Past (done with it) or Archive (to come back to) —
  // migration 0094. Cancel is the default.
  const [dropOpen, setDropOpen] = useState(false);
  function handleDrop(keep: boolean) {
    setDropOpen(false);
    onClose();
    startTransition(async () => {
      await archiveActivity(activity.id, { keep });
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2
            id="activity-modal-title"
            className="break-words text-xl font-semibold tracking-tight"
          >
            {effectiveName}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 shrink-0 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        <DetailsBody activity={activity} instance={instance} isSingle={isSingle} tagMap={tagMap} />

          <div className="flex flex-wrap gap-2 border-t border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            {/* Verdict buttons are status-aware: a row already marked
                completed/missed swaps that verdict's button for
                "Unlabel" (revert to pending) so an accidental tap is
                easy to undo, while still letting you switch to the other
                verdict. */}
            {instance.status === "completed" ? (
              <Secondary
                label="Unlabel"
                disabled={isPending}
                onClick={handleUnlabel}
              />
            ) : (
              <Primary
                label={
                  activity.entry_kind === "form"
                    ? "📋 Fill form"
                    : activity.entry_kind === "workout"
                      ? "🏋 Start workout"
                      : "Complete"
                }
                disabled={isPending}
                onClick={handleComplete}
              />
            )}
            {instance.status === "missed" ? (
              <Secondary
                label="Unlabel"
                disabled={isPending}
                onClick={handleUnlabel}
              />
            ) : (
              <Secondary
                label="Missed"
                disabled={isPending}
                onClick={handleMissed}
              />
            )}
            {/* Comment on THIS occurrence — a post-hoc reflection
                shared with anyone the activity is shared with. The
                button reflects state: bold + ✓ mark when a comment
                already exists on this instance. */}
            <Secondary
              label={instance.comment ? "Comment ✓" : "Comment"}
              disabled={isPending}
              onClick={() => setCommentOpen(true)}
            />
            <Secondary label={opening ? "Opening…" : "Edit"} disabled={isPending || opening} onClick={openEdit} />
            <Secondary
              label="History"
              disabled={isPending}
              onClick={() => setHistoryOpen(true)}
            />
            <Secondary label="Share" disabled={isPending} onClick={() => setShareOpen(true)} />
            <Danger
              label="Drop"
              disabled={isPending}
              onClick={() => setDropOpen(true)}
            />
          </div>
      </div>

      {dropOpen && (
        <DropChoiceModal
          name={activity.name}
          onCancel={() => setDropOpen(false)}
          onChoose={handleDrop}
        />
      )}

      {shareOpen && (
        // Kept from closing the popup underneath with a tap outside.
        <div onClick={(e) => e.stopPropagation()}>
          <ShareActivity activityId={activity.id} name={effectiveName} onClose={() => setShareOpen(false)} />
        </div>
      )}

      {/* Nested history modal — lazy-mounts only when the user clicks
          History. fetchActivityHistory runs once when this mounts and
          renders straight away. Closing it returns the user to the
          parent ActivityModal in whatever mode it was in. */}
      {historyOpen && (
        <ActivityHistoryModal
          activityId={activity.id}
          activityName={activity.name}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      {entryOpen && (
        <StructuredCompleteModal
          instanceId={instance.id}
          activityId={activity.id}
          activityName={instance.overrideName ?? activity.name}
          onClose={() => setEntryOpen(false)}
          onCompleted={() => {
            cheer();
            setEntryOpen(false);
            onClose();
            if (isCurrentlyUnlabeled) {
              dispatchInstanceResolved({ instanceId: instance.id, wasUnlabeled: true });
            }
            router.refresh();
          }}
        />
      )}
      {commentOpen && (
        <CommentModal
          instanceId={instance.id}
          activityName={activity.name}
          initialComment={instance.comment}
          onClose={() => setCommentOpen(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Details body — read-only view of the activity.
// ---------------------------------------------------------------------------

function DetailsBody({
  activity,
  instance,
  isSingle,
  tagMap,
}: {
  activity: DayInstance["activity"];
  instance: DayInstance;
  isSingle: boolean;
  tagMap: TagMap;
}) {
  // Effective per-occurrence values (override wins over series).
  const effectiveNotes = instance.overrideNotes ?? activity.notes;
  const place = instance.overridePlace ?? activity.place;
  const timeFormat = useTimeFormat();
  return (
    <div className="flex-1 overflow-y-auto px-5 py-4">
      <dl className="flex flex-col gap-2 text-sm">
        <DetailRow label="How often">
          {summarizeRhythm(activity.rhythm, activity.scheduled_times)}
        </DetailRow>
        {activity.scheduled_times.length > 0 && (
          <DetailRow label="Time">
            {summarizeScheduledTimes(activity.scheduled_times)}
          </DetailRow>
        )}
        {instance.planned && (
          <DetailRow label="Planned">
            {new Date(`${instance.planned.on}T00:00`).toLocaleDateString(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
            })}
            , {formatTimeRange(instance.planned.start, instance.planned.end, timeFormat)}
          </DetailRow>
        )}
        {place && <DetailRow label="Where">{place}</DetailRow>}
        <DetailRow label={isSingle ? "Scheduled" : "Range"}>
          {summarizeDateRange(
            activity.start_date,
            activity.end_date,
            isSingle
          )}
        </DetailRow>
        {activity.rhythm.type === "frequency" && (
          <DetailRow label="Progress">
            {instance.completionCount} / {activity.rhythm.count}
          </DetailRow>
        )}
        <DetailRow label="This occurrence">
          {new Date(`${instance.scheduled_for}T00:00`).toLocaleDateString(undefined, {
            weekday: "long",
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </DetailRow>
      </dl>

      {effectiveNotes && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-medium text-zinc-500">
            Notes
          </h3>
          <p className="whitespace-pre-wrap break-words text-sm">
            <Linked text={effectiveNotes} />
          </p>
        </div>
      )}

      {instance.comment && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-medium text-zinc-500">
            Comment
          </h3>
          <p className="whitespace-pre-wrap break-words rounded-md bg-zinc-50 px-3 py-2 text-sm italic text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            {instance.comment}
          </p>
        </div>
      )}

      {activity.entry_kind &&
        (instance.status === "completed" || instance.completionCount > 0) && (
          <div className="mt-5">
            <h3 className="mb-2 text-xs font-medium text-zinc-500">
              Logged
            </h3>
            <LoggedEntries
              instanceId={instance.id}
              activityName={instance.overrideName ?? activity.name}
            />
          </div>
        )}

      {TAGS_ON && instance.tags.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-medium text-zinc-500">
            Tags
          </h3>
          <TagChipList
            names={instance.tags}
            tags={tagMap}
            size="sm"
          />
        </div>
      )}

      <div className="mt-5">
        <h3 className="mb-2 text-xs font-medium text-zinc-500">
          Reminders
        </h3>
        {activity.reminders.length === 0 ? (
          <p className="text-sm text-zinc-500">None</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {activity.reminders.map((r, i) => (
              <li key={i}>{formatReminder(normalizeReminder(r))}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <dt className="w-32 shrink-0 text-xs font-medium text-zinc-500">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

function Primary({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex-1 touch-manipulation rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
    >
      {label}
    </button>
  );
}

function Secondary({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex-1 touch-manipulation rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
    >
      {label}
    </button>
  );
}

function Danger({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex-1 touch-manipulation rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
    >
      {label}
    </button>
  );
}
