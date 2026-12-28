"use client";

// ---------------------------------------------------------------------------
// A single activity row inside the Day view list.
//
// The row is **three sibling <button>s** (not a clickable div with nested
// buttons). On iOS Safari, a nested-button structure with stopPropagation
// has been flaky — taps on Complete/Missed sometimes did nothing or
// double-fired. Three siblings sidestep that entirely: each button has its
// own onClick, no event-bubbling games required.
// ---------------------------------------------------------------------------

import { StructuredCompleteModal } from "@/app/_components/entry-modals";
import { GoalBar } from "@/app/_components/goal-bar";
import { inGoalPeriod } from "@/lib/domain/goal-progress";
import { useRef, useState, useTransition } from "react";

import {
  completeInstance,
  missInstance,
  unlabelInstance,
  type MissInstanceResult,
  type UnlabelUndo,
} from "@/app/actions/activities";
import { rhythmCategoryLabel } from "@/lib/domain/rhythm-summary";
import { coerceCompletionMode } from "@/lib/domain/completion-mode";
import type { TagMap } from "@/lib/domain/tags";
import { formatTimeRange } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useConfirmFutureComplete } from "@/lib/ui/confirm-future-client";
import { dispatchInstanceResolved } from "@/lib/ui/instance-resolved-event";
import { normalizeReminder } from "@/lib/validators/reminder";

import { formatReminder } from "./reminders-field";

import { CommentModal } from "./comment-modal";
import type { DayInstance } from "./day-list";
import { EditableProgressBadge } from "./editable-progress-badge";
import { TagChipList } from "./tag-chip";

const FREQUENCY_BADGE_CLASSES =
  "shrink-0 touch-manipulation rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 active:bg-zinc-200 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800";

const PRIORITY_LABEL: Record<number, string> = {
  1: "High",
  2: "Medium",
  3: "Low",
};

const PRIORITY_DOT_CLASS: Record<number, string> = {
  1: "bg-red-500",
  2: "bg-amber-500",
  3: "bg-zinc-400",
};

/** Collective-completion handlers for the community-owned calendar
 *  (setCommunityInstanceStatus). Threaded DayList → DaySection →
 *  InstanceRow. Presence switches a row into inline binary Complete/Missed. */
export type CollectiveHandlers = {
  onComplete: (instanceId: string) => void | Promise<void>;
  onMiss: (instanceId: string) => void | Promise<void>;
  onReset: (instanceId: string) => void | Promise<void>;
};

/** Aggregate-completion handlers for community-owned AGGREGATE activities
 *  (migration 0061). A row whose activity.completion_type === 'aggregate'
 *  shows the group's "N/M done" and lets the viewer mark THEIR OWN status.
 *  `getInfo` returns that occurrence's progress; `onSetMine` records the
 *  caller's status ('none' clears it). Threaded like CollectiveHandlers. */
export type AggregateHandlers = {
  getInfo: (
    instanceId: string
  ) =>
    | { marked: number; total: number; myStatus: "completed" | "missed" | null }
    | undefined;
  onSetMine: (
    instanceId: string,
    status: "completed" | "missed" | "none"
  ) => void | Promise<void>;
};

export function InstanceRow({
  instance,
  todayStr,
  onOpen,
  onResolve,
  onUnresolve,
  resolution,
  tagMap,
  readOnly = false,
  collective,
  aggregate,
}: {
  instance: DayInstance;
  todayStr: string;
  onOpen: () => void;
  /**
   * Mark-in-place callback. Fires when the user completes or misses
   * this occurrence. The parent (DayList) records the resolution and
   * keeps the row in its SLOT (with a status pill) rather than
   * removing it — so rapid down-the-list tapping doesn't reflow the
   * list out from under the user's finger. Resolved rows clear on the
   * next real navigation/refresh.
   *
   * Accumulating (+1) rows only "resolve" on the FINAL +1 that reaches
   * the target; earlier +1s just bump the count in place.
   */
  onResolve: (id: string, status: "completed" | "missed") => void;
  /**
   * Revert callback. Fires when the user taps "Unlabel" on a row they
   * just resolved in place — clears the parent's resolution so the row
   * returns to its actionable (Complete / Missed) state. Pairs with the
   * unlabelInstance server action below, which removes the completion(s)
   * and sets the instance back to pending server-side.
   */
  onUnresolve: (id: string) => void;
  /** This occurrence's current resolution (null = still actionable). */
  resolution: "completed" | "missed" | null;
  /** Name → color lookup for the tag chips below the activity name. */
  tagMap: TagMap;
  /** Read-only (friend view): no Complete/Missed/Unlabel/+1 — just a
   *  static status badge, and the row body isn't clickable. Default
   *  false keeps the dashboard's behavior. */
  readOnly?: boolean;
  /** Collective mode (community-owned calendar): inline Complete/Missed
   *  that call these handlers (setCommunityInstanceStatus) instead of the
   *  personal completion path. Binary — no +1 accumulation, no comment /
   *  unlabel-server. Takes precedence over readOnly. Default absent keeps
   *  the personal + friend behavior unchanged. */
  collective?: CollectiveHandlers;
  /** Aggregate mode (community-owned aggregate activities). When present AND
   *  this row's activity.completion_type === 'aggregate', the row shows the
   *  group's N/M and lets the viewer mark their own — overriding the
   *  collective/personal action buttons. */
  aggregate?: AggregateHandlers;
}) {
  // We keep startTransition (marks the server-action call as a
  // non-blocking transition) but no longer read isPending — the buttons
  // are NOT disabled while the action is in flight, so rapid taps (e.g.
  // +1 +1 +1) all register instead of being eaten by a disabled state.
  const [, startTransition] = useTransition();
  const [commentOpen, setCommentOpen] = useState(false);
  const timeFormat = useTimeFormat();
  const confirmFuture = useConfirmFutureComplete();
  const activity = instance.activity;
  const isFrequency = activity.rhythm.type === "frequency";
  const scheduledTimes = activity.scheduled_times ?? [];

  // Aggregate mode (community-owned 'aggregate' activity): the row shows the
  // group's N/M and lets the viewer mark their own. Takes precedence over the
  // collective/personal action buttons below.
  // Completion mode (0065). 'auto' → comment-only (no manual verdict); it
  // auto-completes once its day passes (persisted by a server backfill). Only
  // applies to the personal actionable path — collective/aggregate community
  // rows have their own controls.
  const completionMode = coerceCompletionMode(activity.completion_mode);
  const autoOnly = completionMode === "auto";

  const isAggregate =
    !!aggregate && activity.completion_type === "aggregate";
  const aggInfo = isAggregate ? aggregate!.getInfo(instance.id) : undefined;
  function handleSetMine(next: "completed" | "missed" | "none") {
    if (!aggregate) return;
    startTransition(async () => {
      await aggregate.onSetMine(instance.id, next);
    });
  }

  // Effective per-occurrence values: an "Edit activity" override on THIS
  // instance wins; otherwise inherit the series (activity) value.
  const effectiveName = instance.overrideName ?? activity.name;
  const effectiveNotes = instance.overrideNotes ?? activity.notes;
  const effectivePriority = instance.overridePriority ?? activity.priority;

  // Friendly category text ("Once", "Daily", "Mon · Wed · Fri", etc.)
  // shown right above the activity name so the user sees what kind of
  // rhythm produced this row without opening the modal.
  const rhythmCategory = rhythmCategoryLabel(
    activity.rhythm,
    scheduledTimes
  );

  const overdueDays =
    instance.scheduled_for < todayStr
      ? daysBetween(instance.scheduled_for, todayStr)
      : 0;

  // "Accumulating" mode = +1 button + editable X/Y progress badge,
  // and a single instance only flips to "completed" once N
  // completions are logged. Fires for:
  //   - frequency rhythms (count comes from rhythm.count)
  //   - ANY rhythm with multiple scheduled_times — multi-time daily,
  //     multi-time weekdays, "do it 3 times today" Once events,
  //     etc. Target = scheduled_times.length.
  // This matches the user's expectation that a multi-times task
  // shouldn't be done after one click.
  const isMultiTime = scheduledTimes.length > 1;
  const isAccumulating = isFrequency || isMultiTime;
  // TS can't narrow rhythm.count from `isFrequency` (boolean) alone,
  // so re-check inline. For non-frequency multi-time activities the
  // target is just the number of scheduled times.
  const accumulatingTarget =
    activity.rhythm.type === "frequency"
      ? activity.rhythm.count
      : isMultiTime
        ? scheduledTimes.length
        : 0;
  // Optimistic completion count for accumulating (+1) rows. Each +1 tap
  // bumps this immediately so the X/Y badge reflects the tap WITHOUT a
  // server round-trip (completeInstance no longer revalidates the page).
  // Resets to 0 whenever the server sends a fresh completionCount — the
  // snapshot pattern (React 19 lints the equivalent useEffect form).
  const [optimisticDelta, setOptimisticDelta] = useState(0);
  const [lastServerCount, setLastServerCount] = useState(
    instance.completionCount
  );
  if (lastServerCount !== instance.completionCount) {
    setLastServerCount(instance.completionCount);
    setOptimisticDelta(0);
  }
  const accumulatingProgress = instance.completionCount + optimisticDelta;

  // Past-due-pending = "Unlabeled" warning, shown for EVERY rhythm
  // type (per user spec). Previously only "Once" (single) rhythms
  // got an overdue banner; daily/weekly/interval/frequency rows now
  // surface the same warning when a scheduled occurrence has slipped
  // past today without a verdict.
  let hint: { text: string; tone: "muted" | "danger" } | null = null;
  if (overdueDays > 0) {
    hint = {
      text:
        overdueDays === 1
          ? "Unlabeled — 1 day ago"
          : `Unlabeled — ${overdueDays} days ago`,
      tone: "danger",
    };
  }

  // True when THIS instance counts as "Unlabeled" right now — past-due
  // pending. Drives the optimistic Unlabeled-chip decrement: only
  // resolving an actually-unlabeled instance should drop the chip.
  // For multi-time / frequency rows we only count the FINAL +1 as a
  // resolution (the count flipping to completed); intermediate +1s
  // don't change the chip.
  const isCurrentlyUnlabeled = instance.scheduled_for < todayStr;

  // Form / Workout activities (migration 0092): Complete opens the form or
  // the guided session; the row resolves once that's saved.
  const entryKind = activity.entry_kind ?? null;
  const [entryOpen, setEntryOpen] = useState(false);
  const [doneThisWeek, setDoneThisWeek] = useState<number | null>(null);

  // A finished row keeps the height it had, so the next row's buttons don't move
  // under a fast thumb.
  const rowRef = useRef<HTMLLIElement>(null);
  const [heldHeight, setHeldHeight] = useState<number>();
  const holdHeight = () => setHeldHeight(rowRef.current?.offsetHeight);

  function handleComplete() {
    if (confirmFuture && instance.scheduled_for > todayStr) {
      const ok = window.confirm(
        `This is scheduled for ${instance.scheduled_for}, in the future. Mark complete anyway?`
      );
      if (!ok) return;
    }
    if (entryKind) {
      setEntryOpen(true);
      return;
    }
    applyCompletedOptimistic();
    startTransition(async () => {
      const r = await completeInstance(instance.id);
      setDoneThisWeek(r?.doneThisWeek ?? null);
    });
  }

  function applyCompletedOptimistic() {
    // Optimistic feedback fires INSTANTLY, before the server call:
    //   - Non-accumulating: one click = done → mark the row resolved
    //     in place (it stays in its slot, so the list doesn't
    //     reflow under rapid tapping).
    //   - Accumulating, last +1 (reaching target): mark resolved.
    //   - Accumulating, mid-progress +1: bump the local count so the
    //     X/Y badge ticks up right away (no server round-trip wait).
    const willFinish =
      !isAccumulating ||
      accumulatingProgress + 1 >= accumulatingTarget;
    if (willFinish) {
      holdHeight();
      onResolve(instance.id, "completed");
      // Drop the Unlabeled chip immediately when an actually-unlabeled
      // instance gets resolved. Skipped for mid-accumulation +1s and
      // future-scheduled rows (those weren't unlabeled to begin with).
      if (isCurrentlyUnlabeled) {
        dispatchInstanceResolved({ wasUnlabeled: true });
      }
    } else {
      setOptimisticDelta((d) => d + 1);
    }
  }

  // The in-flight / finished missInstance call from THIS row, so an in-place
  // Unlabel can undo what the miss rolled forward (a one-off moved to a later
  // day, a make-up occurrence) — waiting for the miss to land first if the
  // user taps Unlabel right away.
  const missResultRef = useRef<Promise<MissInstanceResult> | null>(null);

  function handleMissed() {
    if (confirmFuture && instance.scheduled_for > todayStr) {
      const ok = window.confirm(
        `This is scheduled for ${instance.scheduled_for}, in the future. Mark missed anyway?`
      );
      if (!ok) return;
    }
    // Optimistic mark-in-place — same as Complete. We deliberately do NOT
    // router.refresh() here, even when the server reschedules a single to a
    // new day: a refresh would reset day-list's resolved map and yank every
    // just-resolved row (completed ones included) off the day. The "✗ Missed"
    // row stays in its slot so there's time to Unlabel / Comment; the
    // reschedule surfaces on the next real navigation / reload.
    holdHeight();
    onResolve(instance.id, "missed");
    if (isCurrentlyUnlabeled) {
      dispatchInstanceResolved({ wasUnlabeled: true });
    }
    const pending = missInstance(instance.id);
    missResultRef.current = pending;
    startTransition(async () => {
      await pending;
    });
  }

  // Revert an accidental Complete/Missed without reloading the page.
  // Returns the row to its actionable state instantly, clears any
  // optimistic +1 progress (unlabelInstance wipes every logged
  // completion server-side), and — if this occurrence was past-due —
  // restores the "Unlabeled" chip the resolve had dropped.
  function handleUnlabel() {
    onUnresolve(instance.id);
    setDoneThisWeek(null);
    setOptimisticDelta(-instance.completionCount);
    if (isCurrentlyUnlabeled) {
      dispatchInstanceResolved({ wasUnlabeled: true, delta: 1 });
    }
    const missed = missResultRef.current;
    missResultRef.current = null;
    startTransition(async () => {
      let undo: UnlabelUndo | undefined;
      if (missed) {
        const r = await missed.catch(() => null);
        if (r?.rescheduled) undo = { restoreDate: r.fromDate };
        else if (r?.makeupInstanceId) undo = { makeupInstanceId: r.makeupInstanceId };
      }
      await unlabelInstance(instance.id, undo);
    });
  }

  // Collective mode (community): binary Complete/Missed wired to the
  // community RPCs via the injected handlers. Mark-in-place reuses the same
  // resolved map (onResolve/onUnresolve) as the personal path.
  function handleCollectiveComplete() {
    if (!collective) return;
    if (confirmFuture && instance.scheduled_for > todayStr) {
      const ok = window.confirm(
        `This is scheduled for ${instance.scheduled_for}, in the future. Mark complete anyway?`
      );
      if (!ok) return;
    }
    onResolve(instance.id, "completed");
    if (isCurrentlyUnlabeled) dispatchInstanceResolved({ wasUnlabeled: true });
    startTransition(async () => {
      await collective.onComplete(instance.id);
    });
  }
  function handleCollectiveMiss() {
    if (!collective) return;
    if (confirmFuture && instance.scheduled_for > todayStr) {
      const ok = window.confirm(
        `This is scheduled for ${instance.scheduled_for}, in the future. Mark missed anyway?`
      );
      if (!ok) return;
    }
    onResolve(instance.id, "missed");
    if (isCurrentlyUnlabeled) dispatchInstanceResolved({ wasUnlabeled: true });
    startTransition(async () => {
      await collective.onMiss(instance.id);
    });
  }
  function handleCollectiveReset() {
    if (!collective) return;
    onUnresolve(instance.id);
    if (isCurrentlyUnlabeled)
      dispatchInstanceResolved({ wasUnlabeled: true, delta: 1 });
    startTransition(async () => {
      await collective.onReset(instance.id);
    });
  }

  // Friend (read-only) view: a static status badge replaces all action
  // buttons. Not used in collective mode (community gets inline buttons).
  const roStatus =
    readOnly && !collective
      ? readOnlyStatus(
        instance,
        todayStr,
        isAccumulating,
        accumulatingProgress,
        accumulatingTarget
      )
    : null;

  // The goal moves the moment you finish one (a logged-number goal waits for a reload).
  const g = instance.goalProgress;
  const goal =
    g && g.target > 0
      ? resolution === "completed" &&
        g.unit === undefined &&
        inGoalPeriod(instance.scheduled_for, g.period, todayStr)
        ? { ...g, completed: g.completed + 1 }
        : g
      : null;

  return (
    <li
      ref={rowRef}
      style={resolution ? { minHeight: heldHeight } : undefined}
      className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-md border p-3 transition-colors ${
        resolution === "completed"
          ? "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30"
          : "border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
      } ${resolution === "missed" ? "opacity-60" : ""}`}
    >
      {/* Body — opens the activity. In the dashboard that's the mutation
          modal; in the read-only friend view it opens a read-only detail
          (both flow through onOpen). */}
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer touch-manipulation items-start gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-50"
      >
        <span
          aria-hidden
          title={`${PRIORITY_LABEL[effectivePriority] ?? "Medium"} priority`}
          className={`mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ${
            PRIORITY_DOT_CLASS[effectivePriority] ?? PRIORITY_DOT_CLASS[2]
          }`}
        />
        <div className="min-w-0 flex-1">
          {/* Rhythm-type lozenge sits ABOVE the name as small caps so
              the user sees what kind of activity this is at a glance
              without opening the modal. e.g. "Daily", "Once",
              "Every 3 days", "3x per week". */}
          <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {rhythmCategory}
          </p>
          <div className="flex items-center gap-1.5">
            <p className="activity-title min-w-0 truncate font-medium">{effectiveName}</p>
            {instance.streakDisplay && (
              <span
                title="Current streak (Settings → Streaks)"
                className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-300"
              >
                {instance.streakDisplay}
              </span>
            )}
          </div>
          {effectiveNotes && (
            <p className="truncate text-sm text-zinc-500 dark:text-zinc-500">
              {effectiveNotes}
            </p>
          )}
          {activity.scheduled_times.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">
              {activity.scheduled_times
                .map((t, i) =>
                  formatTimeRange(
                    t,
                    activity.scheduled_end_times?.[i],
                    timeFormat
                  )
                )
                .join(" · ")}
            </p>
          )}
          {/* Reminders row — shows what reminders are CONFIGURED on
              the parent activity (this instance will fire them once
              the delivery pipeline ships in a follow-up). Amber tone
              distinguishes it from the neutral schedule/times/notes
              lines above so a glance conveys "notifications will
              trigger". */}
          {activity.reminders.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-amber-700 dark:text-amber-300">
              Reminds{" "}
              {activity.reminders
                .map((r) => formatReminder(normalizeReminder(r)))
                .join(" · ")}
            </p>
          )}
          {instance.tags.length > 0 && (
            // Per-instance tag snapshot — frozen at generation time.
            // Editing the activity's tags via Edit Activity won't
            // change what's drawn here.
            <div className="mt-1 flex flex-wrap gap-1">
              <TagChipList
                names={instance.tags}
                tags={tagMap}
                size="xs"
              />
            </div>
          )}
          {hint && (
            <p
              className={`mt-0.5 text-xs font-medium uppercase tracking-wide ${
                hint.tone === "danger"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-zinc-500"
              }`}
            >
              {hint.text}
            </p>
          )}
          {resolution === "completed" && doneThisWeek !== null && !isAccumulating && !goal && (
            <span className="mt-0.5 block text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {doneThisWeek === 1 ? "First one this week" : `${doneThisWeek} this week`}
            </span>
          )}
          {goal && <GoalBar progress={goal} />}
        </div>
      </button>

      {isAggregate ? (
        // Aggregate mode (community) — the group's N/M plus the viewer's own
        // ✓/✗ (tap the active one again to clear). Marking hits
        // set_community_member_status; the fraction refreshes from the bundle.
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            title="Members who marked this done / total members"
            className="min-h-11 inline-flex items-center rounded-md bg-zinc-100 px-2.5 py-2 text-xs font-semibold tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          >
            {aggInfo ? `${aggInfo.marked}/${aggInfo.total}` : "—"}
          </span>
          <button
            type="button"
            onClick={() =>
              handleSetMine(aggInfo?.myStatus === "completed" ? "none" : "completed")
            }
            aria-pressed={aggInfo?.myStatus === "completed"}
            title="I did this"
            className={`min-h-11 shrink-0 touch-manipulation rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
              aggInfo?.myStatus === "completed"
                ? "bg-emerald-600 text-white hover:bg-emerald-500"
                : "border border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            }`}
          >
            ✓
          </button>
          <button
            type="button"
            onClick={() =>
              handleSetMine(aggInfo?.myStatus === "missed" ? "none" : "missed")
            }
            aria-pressed={aggInfo?.myStatus === "missed"}
            title="I didn't do this"
            className={`min-h-11 shrink-0 touch-manipulation rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
              aggInfo?.myStatus === "missed"
                ? "bg-red-600 text-white hover:bg-red-500"
                : "border border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            }`}
          >
            ✗
          </button>
        </div>
      ) : collective ? (
        // Collective mode (community) — binary inline Complete/Missed for
        // the whole community; a resolved row shows a pill + Reset.
        resolution ? (
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`min-h-11 inline-flex items-center rounded-md px-3 py-2 text-xs font-semibold ${
                resolution === "completed"
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
              }`}
            >
              {resolution === "completed" ? "✓ Done" : "✗ Missed"}
            </span>
            <button
              type="button"
              onClick={handleCollectiveReset}
              title="Reset this occurrence to pending for the community."
              className="min-h-11 shrink-0 touch-manipulation rounded-md border border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 active:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
            >
              Reset
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={handleCollectiveComplete}
              className="min-h-11 shrink-0 touch-manipulation rounded-md bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 active:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Complete
            </button>
            <button
              type="button"
              onClick={handleCollectiveMiss}
              className="min-h-11 shrink-0 touch-manipulation rounded-md border border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 active:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Missed
            </button>
          </>
        )
      ) : roStatus ? (
        // Read-only friend view — static status, no actions.
        <span
          className={`min-h-11 inline-flex shrink-0 items-center rounded-md px-3 py-2 text-xs font-semibold ${roStatus.cls}`}
        >
          {roStatus.label}
        </span>
      ) : resolution ? (
        // Resolved IN PLACE — the row keeps its slot so the list doesn't
        // reflow under rapid tapping. A status pill replaces the action
        // buttons, alongside "Comment" (reflection about this occurrence)
        // and "Unlabel" (revert an accidental tap). The row otherwise
        // clears on the next navigation/refresh. On a phone the two buttons
        // sit under the pill, so the name keeps its room.
        <div className="flex shrink-0 flex-col items-end sm:flex-row sm:items-center sm:gap-2">
          <span
            className={`inline-flex items-center rounded-md px-3 py-1 text-xs font-semibold sm:min-h-11 sm:py-2 ${
              resolution === "completed"
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
            }`}
          >
            {resolution === "completed" ? "✓ Done" : "✗ Missed"}
          </span>
          <div className="flex gap-3 sm:gap-2">
          <button
            type="button"
            onClick={() => setCommentOpen(true)}
            title={
              instance.comment
                ? "Edit your reflection on this occurrence"
                : "Add a reflection — shared with anyone this activity is shared with"
            }
            className={`tap shrink-0 touch-manipulation pt-1.5 text-xs font-medium transition-colors sm:min-h-11 sm:rounded-md sm:border sm:px-3 sm:py-2 ${
              instance.comment
                ? "border-zinc-900 text-zinc-900 hover:bg-zinc-100 dark:border-zinc-50 dark:text-zinc-50 dark:hover:bg-zinc-900"
                : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            {instance.comment ? "Comment ✓" : "Comment"}
          </button>
          <button
            type="button"
            onClick={handleUnlabel}
            title="Tapped by accident? Revert to pending."
            className="tap shrink-0 touch-manipulation pt-1.5 text-xs font-medium text-zinc-600 transition-colors dark:text-zinc-400 sm:min-h-11 sm:rounded-md sm:border sm:border-zinc-300 sm:px-3 sm:py-2 sm:hover:bg-zinc-100 sm:dark:border-zinc-700 sm:dark:hover:bg-zinc-900"
          >
            Unlabel
          </button>
          </div>
        </div>
      ) : autoOnly ? (
        // Auto-Complete: comment-only. It marks itself complete once its day
        // passes — you can reflect on it but not mark/miss it yourself.
        <div className="flex shrink-0 items-center gap-2">
          <span
            title="This activity auto-completes once its time passes."
            className="hidden text-[11px] text-zinc-400 sm:inline"
          >
            auto
          </span>
          <button
            type="button"
            onClick={() => setCommentOpen(true)}
            title={
              instance.comment
                ? "Edit your reflection on this occurrence"
                : "Add a reflection"
            }
            className={`min-h-11 shrink-0 touch-manipulation rounded-md border px-3 py-2 text-xs font-medium transition-colors active:bg-zinc-100 dark:active:bg-zinc-900 ${
              instance.comment
                ? "border-zinc-900 text-zinc-900 hover:bg-zinc-100 dark:border-zinc-50 dark:text-zinc-50 dark:hover:bg-zinc-900"
                : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
            }`}
          >
            {instance.comment ? "Comment ✓" : "Comment"}
          </button>
        </div>
      ) : (
        <>
          {/* Accumulating progress badge. Shown for frequency rhythms
              AND for any rhythm with multiple scheduled_times — both
              surface a "+1 of N" workflow rather than one-and-done.
              Click the badge to set the count exactly. */}
          {isAccumulating && (
            <EditableProgressBadge
              instanceId={instance.id}
              current={accumulatingProgress}
              target={accumulatingTarget}
              scheduledFor={instance.scheduled_for}
              todayStr={todayStr}
              className={FREQUENCY_BADGE_CLASSES}
            />
          )}

          {/* Complete + Missed as TRUE siblings, not nested. NOT
              disabled while pending: the row marks done in place the
              instant you tap (or the +1 count bumps), so there's no need
              to lock the button — and locking it was eating rapid taps.
              min-h-11 = 44px tap target. */}
          <button
            type="button"
            onClick={handleComplete}
            className="min-h-11 shrink-0 touch-manipulation rounded-md bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 active:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {entryKind === "form"
              ? isAccumulating
                ? "📋 +1"
                : "📋 Form"
              : entryKind === "workout"
                ? "🏋 Start"
                : isAccumulating
                  ? "+1"
                  : "Complete"}
          </button>
          <button
            type="button"
            onClick={handleMissed}
            className="min-h-11 shrink-0 touch-manipulation rounded-md border border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 active:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Missed
          </button>
        </>
      )}
      {entryOpen && (
        <StructuredCompleteModal
          instanceId={instance.id}
          activityId={activity.id}
          activityName={effectiveName}
          onClose={() => setEntryOpen(false)}
          onCompleted={() => {
            setEntryOpen(false);
            applyCompletedOptimistic();
          }}
        />
      )}
      {commentOpen && (
        <CommentModal
          instanceId={instance.id}
          activityName={effectiveName}
          initialComment={instance.comment}
          onClose={() => setCommentOpen(false)}
        />
      )}
    </li>
  );
}

// Read-only status badge text + classes for the friend view (mirrors the
// colors used on the friend calendar / grid).
function readOnlyStatus(
  instance: DayInstance,
  todayStr: string,
  isAccumulating: boolean,
  progress: number,
  target: number
): { label: string; cls: string } {
  if (instance.status === "completed")
    return {
      label: "✓ Done",
      cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    };
  if (instance.status === "missed")
    return {
      label: "✗ Missed",
      cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
    };
  if (isAccumulating)
    return {
      label: `${progress}/${target}`,
      cls: "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400",
    };
  if (instance.scheduled_for < todayStr)
    return {
      label: "Unlabeled",
      cls: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    };
  return {
    label: "Pending",
    cls: "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400",
  };
}

function daysBetween(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split("-").map(Number);
  const [y2, m2, d2] = toYmd.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86_400_000);
}

