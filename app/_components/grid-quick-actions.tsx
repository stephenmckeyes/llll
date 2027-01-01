"use client";

// ---------------------------------------------------------------------------
// GridQuickActions — the small popover a pending Grid cell opens: Complete /
// Missed / Open, so fixing "that one cell" doesn't need the full modal.
//
// - Anchored to the tapped cell (fixed position, flipped above it when there
//   isn't room below, clamped to the viewport).
// - Complete is "+1" for accumulating rows (frequency / multi-time); Form and
//   Workout activities open their form / guided session instead.
// - Same future-date confirmation as the Day list (Settings → Appearance →
//   Completion prompts).
// - Reports the verdict up (onResolved) so the cell recolors at once, then
//   router.refresh()es so streaks / success % / goal bars catch up.
// ---------------------------------------------------------------------------

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";

import { completeInstance, missInstance } from "@/app/actions/activities";
import { celebrate } from "@/lib/ui/celebrate";
import { useConfirmFutureComplete } from "@/lib/ui/confirm-future-client";
import { dispatchInstanceResolved } from "@/lib/ui/instance-resolved-event";

import type { DayInstance } from "./day-list";
import { StructuredCompleteModal } from "./entry-modals";
import { confirmEarly } from "@/lib/ui/confirm-early";

export type QuickTarget = { instance: DayInstance; rect: DOMRect };

const WIDTH = 224;

export function GridQuickActions({
  target,
  todayStr,
  onClose,
  onOpenFull,
  onResolved,
}: {
  target: QuickTarget;
  todayStr: string;
  onClose: () => void;
  /** Open the full ActivityModal for this occurrence. */
  onOpenFull: (inst: DayInstance) => void;
  /** The occurrence's new verdict (for an instant cell recolor). */
  onResolved: (instanceId: string, status: "completed" | "missed") => void;
}) {
  const { instance, rect } = target;
  const router = useRouter();
  const confirmFuture = useConfirmFutureComplete();
  const [pending, startTransition] = useTransition();
  const [entryOpen, setEntryOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: rect.bottom + 6,
    left: rect.left,
  });

  const act = instance.activity;
  const times = act.scheduled_times ?? [];
  const isFrequency = act.rhythm.type === "frequency";
  const target_ =
    act.rhythm.type === "frequency" ? act.rhythm.count : times.length > 1 ? times.length : 1;
  const accumulating = isFrequency || times.length > 1;
  const isPast = instance.scheduled_for < todayStr;
  const isFuture = instance.scheduled_for > todayStr;

  // Place it next to the cell, inside the viewport.
  useLayoutEffect(() => {
    const h = boxRef.current?.offsetHeight ?? 150;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top = rect.bottom + 6;
    if (top + h > vh - 8) top = Math.max(8, rect.top - h - 6);
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - WIDTH / 2), vw - WIDTH - 8);
    setPos({ top, left });
  }, [rect]);

  // Close on Escape, outside tap, or scroll (the anchor moves).
  useEffect(() => {
    if (entryOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose();
    };
    const onScroll = () => onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [entryOpen, onClose]);

  function okFuture(verb: "done" | "missed") {
    if (!confirmFuture || !isFuture) return true;
    return confirmEarly(instance.scheduled_for, verb);
  }

  function finished(status: "completed" | "missed") {
    onResolved(instance.id, status);
    if (isPast) dispatchInstanceResolved({ instanceId: instance.id, wasUnlabeled: true });
  }

  function handleComplete() {
    if (!okFuture("done")) return;
    if (act.entry_kind) {
      setEntryOpen(true);
      return;
    }
    const willFinish = !accumulating || instance.completionCount + 1 >= target_;
    if (willFinish) celebrate();
    startTransition(async () => {
      await completeInstance(instance.id);
      if (willFinish) finished("completed");
      onClose();
      router.refresh();
    });
  }

  function handleMissed() {
    if (!okFuture("missed")) return;
    startTransition(async () => {
      await missInstance(instance.id);
      finished("missed");
      onClose();
      router.refresh();
    });
  }

  if (entryOpen) {
    return (
      <StructuredCompleteModal
        instanceId={instance.id}
        activityId={act.id}
        activityName={instance.overrideName ?? act.name}
        onClose={onClose}
        onCompleted={() => {
          const willFinish = !accumulating || instance.completionCount + 1 >= target_;
          if (willFinish) {
            celebrate();
            finished("completed");
          }
          onClose();
          router.refresh();
        }}
      />
    );
  }

  const name = instance.overrideName ?? act.name;
  const completeLabel =
    act.entry_kind === "form"
      ? "📋 Form"
      : act.entry_kind === "workout"
        ? "🏋 Start"
        : accumulating
          ? `+1 (${instance.completionCount}/${target_})`
          : "Complete";

  return (
    <div
      ref={boxRef}
      role="dialog"
      aria-label={`Quick actions — ${name}`}
      style={{ top: pos.top, left: pos.left, width: WIDTH }}
      className="fixed z-50 rounded-lg border border-zinc-200 bg-white p-2 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
    >
      <div className="mb-2 px-1">
        <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">{name}</div>
        <div className="text-xs text-zinc-500">
          {formatDay(instance.scheduled_for)}
          {isPast ? " · unlabeled" : ""}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={handleComplete}
          disabled={pending}
          className="min-h-[40px] rounded-md bg-emerald-600 px-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {completeLabel}
        </button>
        <button
          type="button"
          onClick={handleMissed}
          disabled={pending}
          className="min-h-[40px] rounded-md bg-red-600 px-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
        >
          Missed
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenFull(instance);
          }}
          disabled={pending}
          className="col-span-2 min-h-[36px] rounded-md border border-zinc-300 px-2 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Open…
        </button>
      </div>
    </div>
  );
}

function formatDay(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
