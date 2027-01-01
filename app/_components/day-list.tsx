"use client";

// ---------------------------------------------------------------------------
// Day-view scrollable list — iPhone-Calendar-list style.
//
//   - All instances are pre-fetched server-side over a wide window
//     (-90 .. +180 days from the URL's ?date= param).
//   - This client component renders every day section (even empty ones)
//     inside an internal scroll container.
//   - As the user scrolls, an IntersectionObserver tracks the topmost
//     visible date and updates the header. The date input + arrows do
//     not navigate the URL — they scroll within the list. The "Today"
//     button scrolls back to today inside the window.
//   - Clicking a row opens the activity modal in place; it does NOT
//     navigate away. Hit Escape, click outside, or press × to close.
// ---------------------------------------------------------------------------

import { addDays, format } from "date-fns";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

import { unlabelInstance } from "@/app/actions/activities";
import {
  frequencyDueDay,
  frequencyPeriodEnd,
} from "@/lib/domain/frequency-period";
import { clashes, timesOn, toHhmm, type Planned } from "@/lib/domain/day-hours";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import type { TagMap } from "@/lib/domain/tags";
import { lastToday } from "@/lib/domain/last-today";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import { useHours } from "@/lib/ui/hours-mode";
import { type Rhythm } from "@/lib/validators/rhythm";

import { DAY_VIEW_AHEAD, DAY_VIEW_BACK } from "@/lib/domain/day-window";
import { dayToPlan } from "@/lib/domain/day-review";

import { DateField } from "./date-field";
import { LinkLoadingBar, LoadingBar, useGo } from "./loading-bar";
import { ActivityModal } from "./activity-modal";
import { CommentModal } from "./comment-modal";
import { HoursDay } from "./hours-day";
import { IncompleteButton, type IncompleteInfo } from "./incomplete-button";
import { InlineAddRow } from "./inline-add-row";
import {
  InstanceRow,
  type CollectiveHandlers,
  type AggregateHandlers,
} from "./instance-row";
import { NewActivityModal } from "./new-activity-modal";
import { PlanDaySheet } from "./plan-day-sheet";
import { ReviewDaySheet } from "./review-day-sheet";

const TOTAL_DAYS = DAY_VIEW_BACK + 1 + DAY_VIEW_AHEAD;

export type DayInstance = {
  id: string;
  scheduled_for: string;
  /** Current verdict. Drives the modal's action bar — a completed or
   *  missed occurrence offers "Unlabel" (revert to pending) in place of
   *  the verdict it already carries. */
  status: "pending" | "completed" | "missed";
  completionCount: number;
  /** Tag NAMES snapshotted at instance generation. Per-instance —
   *  doesn't change when the activity's `default_skill_tags` is
   *  edited via Edit Activity. Edit Rhythm regenerates pending future
   *  instances and they pick up the fresh snapshot. */
  tags: string[];
  /** Per-occurrence overrides set by "Edit activity" (NULL = inherit
   *  from the parent activity). Display uses `overrideX ?? activity.X`;
   *  "Edit rhythm" edits the series and ignores these. Editing one
   *  occurrence never touches any other occurrence. */
  overrideName: string | null;
  overrideNotes: string | null;
  overridePriority: number | null;
  /** Where this one happens, if it's different from usual. */
  overridePlace?: string | null;
  /** The one thing marked as the priority (private; never on a friend's view). */
  isPriority?: boolean;
  /** Post-hoc reflection about THIS occurrence — freely editable via the
   *  Comment button on the row's resolved state, the dropdown row, and
   *  the modal. NULL / empty = no comment. Shared with friends who have
   *  share_progress on the parent activity. */
  comment: string | null;
  /** The time picked for this occurrence on one day (migration 0126). */
  planned?: Planned | null;
  /** Opt-in streak label for the calendar day list (Settings → Streaks →
   *  "Show streaks on the calendar"). Pre-formatted server-side via
   *  formatStreakDisplay (🔥5w / Σ12 / "3 to go"); null / undefined = show
   *  nothing. Only the personal day view sets it. */
  streakDisplay?: string | null;
  activity: {
    id: string;
    name: string;
    notes: string | null;
    /** Where it happens, in the person's own words. Shared along with the activity. */
    place?: string | null;
    rhythm: Rhythm;
    priority: number;
    scheduled_times: string[];
    /** Parallel to scheduled_times (migration 0032). Empty string in
     *  a slot = "no end time" for that occurrence. Optional so
     *  callers that don't fetch the column still typecheck; display
     *  code treats missing / short as trailing "". */
    scheduled_end_times?: string[];
    /** Activity's CURRENT tag set. Use this for activity-level
     *  surfaces (modal details, edit form, archive cards). For
     *  per-occurrence surfaces (Day banner, Week dots, Month dots),
     *  read from the instance's `tags` snapshot instead. */
    default_skill_tags: string[];
    start_date: string;
    end_date: string | null;
    archived_at: string | null;
    reminders: Array<{ amount: number; unit: string }>;
    /** Show this activity on the Grid (Settings → Streaks unrelated;
     *  see migration 0016). Needed so Edit Rhythm can prefill the
     *  Track-on-Grid toggle. */
    track_on_grid: boolean;
    /** Auto-archive on completion (migration 0026). */
    auto_archive: boolean;
    /** Community-owned completion model (migration 0061): 'aggregate' rows
     *  render per-member "N/M" marking instead of a single shared verdict.
     *  Only community-owned activities set this; undefined = 'collective'
     *  (the shared/personal default). */
    completion_type?: "collective" | "aggregate";
    /** Structured completion (migration 0092): 'form' / 'workout' swap the
     *  one-tap Complete for a form or a guided workout. null/undefined =
     *  plain Complete. The schema itself is loaded on demand. */
    entry_kind?: "form" | "workout" | null;
  };
};

// A row in the Completed/Missed dropdown. Holds the full DayInstance so
// the row click can open the same ActivityModal a pending row would
// open — no follow-up fetch needed.
//
// For non-frequency rhythms each entry is one whole instance (id ==
// instance id). For frequency rhythms each LIVE COMPLETION becomes its
// own row (id is a synthetic `${instanceId}:${completionId}` so React
// can distinguish them) and the inline Unlabel button is hidden, because
// unlabelInstance() nukes every completion on the instance — destructive
// when the user only meant to undo one. The modal still opens normally
// and exposes the granular goal/progress controls there.
export type DayMarkedItem = {
  /** Stable React key. May be a synthetic ID for per-completion entries. */
  id: string;
  /** The real activity_instance ID — what unlabelInstance() takes. */
  instanceId: string;
  /** If true, the inline "Unlabel" button is omitted (see comment above).
   *  Default false / undefined → button shown as before. */
  hideInlineUnlabel?: boolean;
  instance: DayInstance;
};

export function DayList({
  initialDate,
  initialAt,
  justAdded,
  instances,
  completedByDate,
  missedByDate,
  todayStr,
  incompleteInfo,
  tagMap,
  readOnly = false,
  onReadOnlyOpen,
  onUnlabeledJump,
  chipsSlot,
  topSlot,
  fillHeight = false,
  collective,
  aggregate,
}: {
  initialDate: string;
  /** By the hour: the time to open at, "HH:MM". */
  initialAt?: string;
  /** The activity that was just added, to scroll to and light up on that day. */
  justAdded?: string;
  completedByDate: Record<string, DayMarkedItem[]>;
  missedByDate: Record<string, DayMarkedItem[]>;
  instances: DayInstance[];
  todayStr: string;
  incompleteInfo: IncompleteInfo;
  tagMap: TagMap;
  /** Optional accessory rendered at the far right of the date-input
   *  row (same line as ← input → Today Unlabeled): the List | Hours
   *  switch, and Filters if it's turned on. */
  chipsSlot?: React.ReactNode;
  /** Shown between the date controls and the list. */
  topSlot?: React.ReactNode;
  /** Dashboard-only: fill the bounded parent (root flex-1, list flex-1)
   *  so the date navigator pins and only the day list scrolls. Left
   *  false for the friend view, which renders DayList inside an
   *  unbounded (min-h-svh) page and needs the fixed h-[60vh]/68vh. */
  fillHeight?: boolean;
  /** Read-only friend view: same infinite-scroll day list, but no
   *  Complete/Missed/Unlabel/+Add and no mutation modals — rows show a
   *  static status. Default false keeps the dashboard unchanged. */
  readOnly?: boolean;
  /** In read-only mode, tapping a row calls this (instead of opening the
   *  owner-only mutation modal) so the friend view can show its own
   *  read-only detail. */
  onReadOnlyOpen?: (inst: DayInstance) => void;
  /** In read-only mode, wiring this makes the "Unlabeled (N)" chip
   *  show and jump to the friend's oldest past-due date via a client
   *  callback (their friend view keeps sub + date as client state
   *  rather than URL params, so a Link won't reach it). */
  onUnlabeledJump?: (date: string) => void;
  /** Collective-completion handlers (community-owned calendar). When set,
   *  rows render inline Complete/Missed wired to these instead of the
   *  personal path or the read-only static badge. */
  collective?: CollectiveHandlers;
  aggregate?: AggregateHandlers;
}) {
  const router = useRouter();
  const [going, go] = useGo();
  const [, startUnlabelTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [currentDate, setCurrentDate] = useState(initialDate);
  const [dateInputValue, setDateInputValue] = useState(initialDate);
  const [openInstance, setOpenInstance] = useState<DayInstance | null>(null);
  // Which day's "+ Add activity" placeholder was tapped (null = closed).
  // Opens NewActivityModal pre-dated to that day.
  const [addDay, setAddDay] = useState<string | null>(null);
  // The day being planned (null = closed).
  const [planFor, setPlanFor] = useState<string | null>(null);
  // The day being looked back at: today or yesterday (null = closed).
  const [reviewFor, setReviewFor] = useState<string | null>(null);
  const hours = useHours();
  // The hour being pointed at, after a tap on a week.
  const opened = initialAt ? `${initialDate} ${initialAt}` : null;
  const [spot, setSpot] = useState(opened);
  const [wasOpened, setWasOpened] = useState(opened);
  if (wasOpened !== opened) {
    setWasOpened(opened);
    if (opened) setSpot(opened);
  }

  // Found, seen, and then a row like any other.
  const [lit, setLit] = useState(justAdded ?? null);
  const [wasAdded, setWasAdded] = useState(justAdded);
  if (wasAdded !== justAdded) {
    setWasAdded(justAdded);
    if (justAdded) setLit(justAdded);
  }
  useEffect(() => {
    if (!lit) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url.toString());
    // After the scroll below has stopped trying.
    const t = setTimeout(() => setLit(null), 6000);
    return () => clearTimeout(t);
  }, [lit]);

  // "I just resolved this" map: instanceId → "completed" | "missed".
  //
  // We DON'T remove resolved rows from the list — we mark them in place
  // (with a status pill). Removing them caused the list to
  // reflow under the user's finger during rapid down-the-list tapping:
  // tap row A, A vanishes, B jumps into A's spot, the next tap lands on
  // B instead of where the user aimed. Keeping the row's slot stable
  // fixes that. The map resets on every fresh `instances` prop (a real
  // navigation / refresh), at which point resolved rows have moved into
  // the Completed/Missed dropdown server-side.
  const [resolved, setResolved] = useState<
    ReadonlyMap<string, "completed" | "missed">
  >(new Map());
  // scheduled_for is in the key so the resolved map ALSO clears when a
  // row moves (missInstance on a single reschedules to a new date). Left
  // out, a rescheduled instance would keep its stale "✗ Missed" pill on
  // its new day until a manual refresh.
  const instancesKey = instances
    .map((i) => `${i.id}:${i.scheduled_for}:${i.completionCount}`)
    .join(",");
  const [lastKey, setLastKey] = useState(instancesKey);
  if (lastKey !== instancesKey) {
    setLastKey(instancesKey);
    setResolved(new Map());
  }

  const markResolved = useCallback(
    (id: string, status: "completed" | "missed") => {
      setResolved((prev) => {
        const next = new Map(prev);
        next.set(id, status);
        return next;
      });
    },
    []
  );

  // Undo a mark-in-place resolution (the "Unlabel" button on a row the
  // user just completed/missed). Drops the entry so the row re-renders
  // with its Complete/Missed buttons; the server-side revert is fired by
  // the row itself via unlabelInstance.
  const clearResolved = useCallback((id: string) => {
    setResolved((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  // Unlabel a row that's ALREADY in the Completed/Missed dropdown (resolved
  // in a previous session / before the last refresh). Unlike the in-place
  // revert above, these rows are server-rendered into the dropdown, so we
  // revert on the server then router.refresh() to move the row back into
  // the active list. This is a deliberate one-off correction (not the
  // rapid-tap path), so a soft refresh here is fine.
  const handleDropdownUnlabel = useCallback(
    (id: string) => {
      startUnlabelTransition(async () => {
        await unlabelInstance(id);
        router.refresh();
      });
    },
    [router]
  );

  // Group instances by date for fast lookup. Archived activities are
  // filtered out; resolved rows STAY (rendered as done in place).
  const live = useMemo(
    () => instances.filter((i) => !i.activity.archived_at),
    [instances]
  );

  // Build the day sections in chronological order.
  const windowStart = addDaysToYmd(initialDate, -DAY_VIEW_BACK);
  const windowEnd = addDaysToYmd(initialDate, DAY_VIEW_AHEAD);
  const days = useMemo(() => {
    const first = parseLocalDate(windowStart);
    return Array.from({ length: TOTAL_DAYS }, (_, i) => {
      const date = addDays(first, i);
      const dateStr = format(date, "yyyy-MM-dd");
      const visible = live
        .filter((inst) => visibleOnDay(inst, dateStr, todayStr))
        .sort((a, b) => compareForDay(a, b, dateStr));
      return { date, dateStr, visible };
    });
  }, [windowStart, live, todayStr]);
  const lastOne =
    readOnly || collective
      ? null
      : lastToday(todayStr, days.find((d) => d.dateStr === todayStr)?.visible ?? [], resolved, {
          completed: completedByDate[todayStr]?.length ?? 0,
          missed: missedByDate[todayStr]?.length ?? 0,
        });

  // Snap the scroll to `initialDate` on mount, and back to the day being
  // looked at when the List | Hours switch changes what's there. By the hour,
  // to the hour worth seeing on each day.
  //
  // iOS Safari specifically:
  //   - scrollTop assignments can be silently dropped on freshly-
  //     mounted containers until the compositor commits the scroll
  //     layer. Workaround: read container.offsetHeight before every
  //     write (forces layer promotion + reflow).
  //   - `scrollIntoView` is more reliable than manual scrollTop
  //     math on iOS. Try it first; fall back to scrollTop if the
  //     target still isn't at container top afterwards.
  //   - Layout of three months of days streams in over many more
  //     frames than on desktop.
  const isFirstMountRef = useRef(true);
  const lastHoursRef = useRef(hours);
  const currentDateRef = useRef(initialDate);
  useLayoutEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    const anchor = lastHoursRef.current === hours ? initialDate : currentDateRef.current;
    lastHoursRef.current = hours;

    // Hard-reset scroll only on subsequent runs (List | Hours,
    // initialDate change). On the FIRST mount the pre-hydration
    // <script> serialized after the container has already set
    // scrollTop to today's offsetTop — undoing that here would
    // reintroduce the flash of windowStart (May 12) we're trying
    // to avoid. Retries still run, but doScroll's first attempt
    // sees target already at top and settles immediately.
    if (!isFirstMountRef.current) {
      container.scrollTop = 0;
    }
    isFirstMountRef.current = false;

    // Two flags that STOP the retry machinery:
    //   - `settled`  = we verified target lands within 5 px of top
    //   - `userTook` = user touched the container / dispatched a real
    //                  scroll event that wasn't from our writes
    // Either one shuts down retries so we never fight the user's
    // scrolling. Without this, ResizeObserver ticks (fired every
    // time content-visibility promotes an offscreen section) and
    // the setTimeout sweep would snap the user back to today.
    let settled = false;
    let userTook = false;

    // By the hour, today opens a few hours back once the morning is behind you.
    const findTarget = () => placeIn(container, anchor);

    const isTargetAtTop = (): boolean => {
      const target = findTarget();
      if (!target) return false;
      const rect = target.getBoundingClientRect();
      const below = rect.top - container.getBoundingClientRect().top;
      // Late in the day there may not be enough left to bring it all the way up.
      const atEnd = container.scrollTop + container.clientHeight >= container.scrollHeight - 2;
      return Math.abs(below) <= 5 || (below > 0 && atEnd);
    };

    const doScroll = () => {
      if (cancelled || settled || userTook) return;
      const target = findTarget();
      if (!target) return;

      // iOS layer-promotion: force reflow before the write.
      void container.offsetHeight;

      // Mark that the NEXT scroll event was fired by us (via a small
      // window of time), so the user-scroll detector doesn't confuse
      // our own writes for user input.
      lastProgrammaticScrollAt = performance.now();

      try {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior: "auto" });
      } catch {
        /* fall through */
      }

      requestAnimationFrame(() => {
        if (cancelled || userTook) return;
        if (!isTargetAtTop()) {
          lastProgrammaticScrollAt = performance.now();
          container.scrollTop += target.getBoundingClientRect().top - container.getBoundingClientRect().top;
        }
        // Verify one more frame later — if we landed, mark settled
        // so nothing else retries.
        requestAnimationFrame(() => {
          if (cancelled || userTook) return;
          if (isTargetAtTop()) settled = true;
        });
      });
    };

    // Distinguish user scrolls from our own. A scroll event within
    // ~200 ms of a programmatic write is ours. Anything else is the
    // user, and we bail out of the retry loop immediately.
    // Seed with `now` so the pre-hydration inline script's own scroll
    // event (fired during HTML parse, delivered on first tick after
    // hydration) doesn't get misclassified as a user scroll and kill
    // the retry loop.
    let lastProgrammaticScrollAt = performance.now();
    const onScroll = () => {
      if (cancelled) return;
      const dt = performance.now() - lastProgrammaticScrollAt;
      if (dt > 200) {
        userTook = true;
      }
    };
    // Also treat any direct touch on the container as user intent —
    // catches the case where iOS Safari fires touch events before
    // any scroll event.
    const onTouch = () => {
      if (cancelled) return;
      userTook = true;
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    container.addEventListener("touchstart", onTouch, { passive: true });
    container.addEventListener("wheel", onTouch, { passive: true });

    // Attempt 1: sync.
    doScroll();

    // Attempts 2–3: next two frames.
    const raf1 = requestAnimationFrame(() => {
      doScroll();
      requestAnimationFrame(doScroll);
    });

    // Attempts 4+: on ResizeObserver ticks, but ONLY if not settled
    // and the user hasn't scrolled.
    let lastContentHeight = container.scrollHeight;
    let lastContainerHeight = container.clientHeight;
    const observer = new ResizeObserver(() => {
      if (cancelled || settled || userTook) return;
      const h = container.scrollHeight;
      const c = container.clientHeight;
      if (h !== lastContentHeight || c !== lastContainerHeight) {
        lastContentHeight = h;
        lastContainerHeight = c;
        doScroll();
      }
    });
    observer.observe(container);
    const content = container.firstElementChild;
    if (content) observer.observe(content);

    // Timer sweep for slow iOS layout — also short-circuited by
    // settled / userTook.
    const timers = [50, 200, 500, 1000, 2000, 4000].map((ms) =>
      setTimeout(() => {
        if (cancelled || settled || userTook) return;
        doScroll();
      }, ms)
    );

    // Tear down observer after 5 s regardless.
    const disconnectTimer = setTimeout(() => observer.disconnect(), 5000);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      timers.forEach(clearTimeout);
      clearTimeout(disconnectTimer);
      observer.disconnect();
      container.removeEventListener("scroll", onScroll);
      container.removeEventListener("touchstart", onTouch);
      container.removeEventListener("wheel", onTouch);
    };
  }, [initialDate, hours, opened, justAdded]);

  // Sync the date input with the URL's initial date if it changes
  // externally (e.g., the user used the View Switcher to navigate and
  // came back). Done as derived state during render rather than in an
  // effect — React 19 lints `useEffect(() => setX(prop), [prop])`
  // because it triggers a cascading render. The snapshot below lets us
  // detect the prop change exactly once per change.
  const [initialDateSnapshot, setInitialDateSnapshot] = useState(initialDate);
  if (initialDateSnapshot !== initialDate) {
    setInitialDateSnapshot(initialDate);
    setCurrentDate(initialDate);
    setDateInputValue(initialDate);
  }

  // Silently mirror the currently-viewed day back into the URL as
  // ?date=<currentDate>. Uses history.replaceState (no navigation,
  // no re-render, no new history entry) — the URL just tracks where
  // the user is looking so:
  //   - Filters can keep the current day instead of jumping to today.
  //   - Refresh / share URL includes the current day (bookmarkable).
  //
  // Cold-open protection is upstream in page.tsx: `sec-fetch-site ===
  // "none"` + any stale `?date` redirects to `/`. So bookmarkable
  // dates don't outlive a cold open — user still lands on today when
  // they open the app fresh.
  useEffect(() => {
    currentDateRef.current = currentDate;
    const url = new URL(window.location.href);
    if (url.searchParams.get("date") === currentDate) return;
    url.searchParams.set("date", currentDate);
    url.searchParams.delete("at");
    window.history.replaceState(window.history.state, "", url.toString());
  }, [currentDate]);

  // Track the topmost visible day section while scrolling.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let frame: number | null = null;
    const update = () => {
      const containerRect = container.getBoundingClientRect();
      const sections = container.querySelectorAll<HTMLElement>("[data-date]");
      // The header shows the day whose section currently occupies the TOP of
      // the viewport, and KEEPS showing it until that day's last activity
      // scrolls past (i.e. until the next day's header reaches the top).
      // That's the LAST section whose top has reached/passed the viewport top
      // (greatest `top` among those <= a small threshold). Before the first
      // section reaches the top, fall back to the topmost (nearest) section.
      // px: a day becomes active as its header nears the top. More than the 8 px a day
      // settles at after a jump, or rounding could leave yesterday's date showing.
      const THRESHOLD = 12;
      let activeDate: string | null = null;
      let activeTop = Number.NEGATIVE_INFINITY;
      let firstDate: string | null = null;
      let firstTop = Number.POSITIVE_INFINITY;
      for (const sec of sections) {
        const top = sec.getBoundingClientRect().top - containerRect.top;
        if (top <= THRESHOLD && top > activeTop) {
          activeTop = top;
          activeDate = sec.getAttribute("data-date");
        }
        if (top < firstTop) {
          firstTop = top;
          firstDate = sec.getAttribute("data-date");
        }
      }
      const bestDate = activeDate ?? firstDate;
      if (bestDate) {
        setCurrentDate((prev) => (prev === bestDate ? prev : bestDate!));
        setDateInputValue((prev) => (prev === bestDate ? prev : bestDate!));
      }
    };

    const onScroll = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        update();
        frame = null;
      });
    };

    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, []);

  const jumpTo = useCallback(
    (dateStr: string) => {
      if (dateStr < windowStart || dateStr > windowEnd) {
        // A friend's or group's calendar re-centers itself.
        if (readOnly && onUnlabeledJump) {
          onUnlabeledJump(dateStr);
          return;
        }
        // Out of pre-rendered window — full navigation reload.
        go(`/?view=day&date=${dateStr}`);
        return;
      }
      // Use container.scrollTo on the actual scroll element. iOS Safari
      // handles native scrollTo reliably; scrollIntoView({behavior:"smooth"})
      // does not always animate / scroll inside an internal container.
      setSpot(null);
      // By the hour a day is a screen or more, so far away is a jump.
      const far = hours && Math.abs(Date.parse(dateStr) - Date.parse(currentDateRef.current)) > 2 * 86_400_000;
      scrollContainerTo(containerRef.current, dateStr, far ? "auto" : "smooth");
    },
    [go, hours, windowStart, windowEnd, readOnly, onUnlabeledJump]
  );
  const openDay = readOnly ? (onReadOnlyOpen ?? nothing) : setOpenInstance;

  function shiftDays(delta: number) {
    jumpTo(addDaysToYmd(currentDate, delta));
  }

  return (
    <div className={`flex flex-col gap-3 ${fillHeight ? "min-h-0 flex-1" : ""}`}>
      {going && <LoadingBar />}
      {/* Date navigator — pinned above the scroll container, never
          scrolls.
          The arrows hug a FIXED-WIDTH date field, so they stay in
          EXACTLY the same place when stepping day by day.
          The "< MMM YYYY" back link on the left drills
          up to Month view for the currently-viewed day — same target as
          tapping the Month section tab, but without losing your place.
          Mirrors iPhone Calendar's drill-up affordance. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-x-2">
        {!readOnly && (
          <Link
            href={`/?view=month&date=${currentDate}`}
            className="tap mr-auto shrink-0 rounded-md px-1 py-1 text-sm font-semibold text-zinc-500 hover:bg-zinc-100 sm:mr-2 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
            aria-label={`Go to month view of ${format(parseLocalDate(currentDate), "MMMM yyyy")}`}
          >
            ‹ {format(parseLocalDate(currentDate), "MMM yyyy")}
            <LinkLoadingBar />
          </Link>
        )}
        {/* Wraps on narrow screens so nothing is pushed off the right edge. */}
        <button
          type="button"
          onClick={() => shiftDays(-1)}
          aria-label="Previous day"
          className="tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          ←
        </button>
        <DateField
          value={dateInputValue}
          label={labelShort(currentDate)}
          title="Go to a date"
          width="w-[6.5rem]"
          onChange={(v) => {
            setDateInputValue(v);
            if (/^\d{4}-\d{2}-\d{2}$/.test(v)) jumpTo(v);
          }}
        />
        <button
          type="button"
          onClick={() => shiftDays(1)}
          aria-label="Next day"
          className="tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          →
        </button>
        <button
          type="button"
          onClick={() => jumpTo(todayStr)}
          className="tap shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
        >
          Today
        </button>
        {/* The Unlabeled chip's default Link points at the user's OWN
            day view. In read-only friend mode the chip only shows
            when the friend calendar wires up an `onUnlabeledJump`
            callback — which replaces the Link with a client-side
            jump into that friend's Day sub-view. */}
        {readOnly ? (
          onUnlabeledJump && (
            <IncompleteButton
              info={incompleteInfo}
              onJump={onUnlabeledJump}
            />
          )
        ) : (
          <IncompleteButton info={incompleteInfo} />
        )}
        {/* Chips slot — right-aligned via ml-auto so the date
            controls keep their left grouping. */}
        {(chipsSlot || !readOnly) && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  // In the evening, today is nearly done: plan tomorrow.
                  const next = new Date().getHours() >= 20 ? addDaysToYmd(todayStr, 1) : todayStr;
                  setPlanFor(currentDate > next ? currentDate : next);
                }}
                className="min-h-10 touch-manipulation rounded-md border border-zinc-300 px-3 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              >
                Plan
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                // In the morning the day worth looking back at is yesterday.
                onClick={() => setReviewFor(dayToPlan(new Date().getHours()) === "today" ? addDaysToYmd(todayStr, -1) : todayStr)}
                className="min-h-10 touch-manipulation rounded-md border border-zinc-300 px-3 text-sm font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              >
                Review
              </button>
            )}
            {chipsSlot}
          </div>
        )}
      </div>

      {topSlot}

      {/* Scrollable list.
          `h-[60vh]` (with vh, not svh) is intentional: iOS Safari before
          15.4 doesn't support svh; without an explicit height the container
          grows to its content and the whole page scrolls instead of the
          list — which is what was making rows un-tappable on mobile. */}
      <div
        ref={containerRef}
        data-day-scroll="true"
        // Vertical scroll only. `overflow-x-hidden` clips any sideways
        // overflow and `touch-pan-y` tells the browser to honor only
        // up/down panning gestures — so a slightly-diagonal swipe never
        // scrolls the list left/right. By the hour, a busy stretch does scroll
        // sideways inside, and a parent that only allows up/down would stop it.
        //
        // `overflow-anchor: none` disables the browser's scroll-
        // anchoring heuristic. Without this, when List | Hours changes
        // every section's height, the browser adjusts scrollTop itself
        // and lands on the wrong date. The scroll effect above places
        // the user, not the browser.
        style={{ overflowAnchor: "none" }}
        // fillHeight (dashboard): fill the bounded parent so only this
        // list scrolls. Otherwise (friend view, unbounded page): keep
        // the explicit h-[60vh]/68vh — see the note above re: iOS.
        className={`${hours ? "" : "touch-pan-y"} overflow-y-auto overflow-x-hidden overscroll-contain pr-2 ${
          fillHeight ? "min-h-0 flex-1" : "h-[60vh] min-h-[20rem] sm:h-[68vh]"
        }`}
      >
        <div className="flex flex-col gap-4">
          <MoreDays onClick={() => jumpTo(addDaysToYmd(windowStart, -1))}>Earlier days</MoreDays>
          {days.map((d) => (
            <DaySection
              key={d.dateStr}
              date={d.date}
              dateStr={d.dateStr}
              visible={d.visible}
              completed={completedByDate[d.dateStr] ?? NONE}
              missed={missedByDate[d.dateStr] ?? NONE}
              todayStr={todayStr}
              onOpenInstance={openDay}
              resolved={resolved}
              onResolve={markResolved}
              onUnresolve={clearResolved}
              onDropdownUnlabel={handleDropdownUnlabel}
              onAdd={setAddDay}
              readOnly={readOnly}
              tagMap={tagMap}
              hours={hours}
              spot={spot?.startsWith(d.dateStr) ? spot.slice(11) : null}
              justAdded={d.dateStr === initialDate ? lit : null}
              lastOne={d.dateStr === todayStr ? lastOne : null}
              first={d.dateStr === initialDate}
              collective={collective} aggregate={aggregate}
            />
          ))}
          <MoreDays onClick={() => jumpTo(addDaysToYmd(windowEnd, 1))}>Later days</MoreDays>
        </div>
      </div>
      {/* Pre-hydration scroll anchor.
          SSR ships this <script> serialized *after* all day sections,
          so when the browser parses the HTML it can already resolve
          `#day-${initialDate}` and set the scroll container's
          scrollTop before the first paint. Result: cold-open lands
          on today with no visible flash of windowStart (May 12).
          React ignores <script> during hydration; our useLayoutEffect
          also skips its scrollTop=0 reset on the first run so it
          doesn't undo what this script already did. */}
      {/* Server-only pre-hydration scroll anchor — wrapped so the client
          never renders a <script> (avoids React 19's client <script>
          warning); the useLayoutEffect handles client-nav positioning. */}
      {/* Identical markup on server and client (raw HTML, so React never
          creates a <script> element and hydration matches). The browser runs
          it while parsing the server HTML; scripts inserted via innerHTML on
          a client render never execute, so client navigations are inert. */}
      <div
        hidden
        dangerouslySetInnerHTML={{
          __html: `<script>(function(){try{var s=document.getElementById('day-${initialDate}');if(!s)return;var c=s.closest('[data-day-scroll]');if(!c)return;c.scrollTop=s.offsetTop;}catch(e){}})();</script>`,
        }}
      />

      {/* Mutation modals never mount in read-only mode (openInstance /
          addDay can't be set there). */}
      {!readOnly && openInstance && (
        <ActivityModal
          instance={openInstance}
          todayStr={todayStr}
          onClose={() => setOpenInstance(null)}
          tagMap={tagMap}
          lastToday={openInstance.id === lastOne}
        />
      )}

      {!readOnly && addDay && (
        <NewActivityModal
          startDate={addDay}
          tagMap={tagMap}
          onClose={() => setAddDay(null)}
        />
      )}

      {!readOnly && reviewFor && (
        <ReviewDaySheet
          key={reviewFor}
          day={reviewFor}
          days={[
            { day: addDaysToYmd(todayStr, -1), label: "Yesterday", next: "today" },
            { day: todayStr, label: "Today", next: "tomorrow" },
          ]}
          onDay={setReviewFor}
          pending={live
            .filter((i) => !resolved.has(i.id) && i.scheduled_for <= reviewFor && visibleOnDay(i, reviewFor, todayStr))
            .sort((a, b) => compareForDay(a, b, reviewFor))}
          alsoDone={(completedByDate[reviewFor] ?? [])
            .filter((c) => c.instance.activity.rhythm.type === "frequency")
            .map((c) => c.instanceId)}
          onPlan={(when) => {
            setPlanFor(when === "today" ? todayStr : addDaysToYmd(todayStr, 1));
            setReviewFor(null);
          }}
          todayStr={todayStr}
          onClose={() => setReviewFor(null)}
        />
      )}

      {!readOnly && planFor && (
        <PlanDaySheet
          day={planFor}
          days={[...new Set([todayStr, addDaysToYmd(todayStr, 1), planFor])].map((d, i) => ({
            day: d,
            label: ["Today", "Tomorrow"][i] ?? labelShort(d),
          }))}
          onDay={setPlanFor}
          instances={live
            .filter((i) => !resolved.has(i.id) && visibleOnDay(i, planFor, todayStr))
            .sort((a, b) => compareForDay(a, b, planFor))}
          onClose={() => setPlanFor(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const NONE: DayMarkedItem[] = [];
const nothing = () => {};

/** Kept as it was while another day scrolls by: there are three months of these. */
const DaySection = memo(function DaySection({
  date,
  dateStr,
  visible,
  completed,
  missed,
  todayStr,
  onOpenInstance,
  resolved,
  onResolve,
  onUnresolve,
  onDropdownUnlabel,
  onAdd,
  readOnly,
  tagMap,
  hours,
  spot,
  justAdded,
  lastOne,
  first,
  collective,
  aggregate,
}: {
  date: Date;
  dateStr: string;
  visible: DayInstance[];
  completed: DayMarkedItem[];
  missed: DayMarkedItem[];
  todayStr: string;
  onOpenInstance: (inst: DayInstance) => void;
  resolved: ReadonlyMap<string, "completed" | "missed">;
  onResolve: (id: string, status: "completed" | "missed") => void;
  onUnresolve: (id: string) => void;
  onDropdownUnlabel: (id: string) => void;
  onAdd: (dateStr: string) => void;
  readOnly: boolean;
  tagMap: TagMap;
  /** By the hour instead of a list. */
  hours: boolean;
  /** By the hour: the one to point at. */
  spot: string | null;
  /** The activity just put on this day. */
  justAdded: string | null;
  /** The only one left today, once the rest is done. */
  lastOne: string | null;
  /** The day the list opened at. */
  first: boolean;
  collective?: CollectiveHandlers;
  aggregate?: AggregateHandlers;
}) {
  const isToday = dateStr === todayStr;
  const totalMarked = completed.length + missed.length;
  const timeFormat = useTimeFormat();
  const both = useMemo(
    () =>
      clashes(
        visible.flatMap((inst) =>
          timesOn(inst, dateStr).map((s, i) => ({
            ...s,
            key: `${inst.id}:${i}`,
            data: null,
            quiet: resolved.has(inst.id) || i < inst.completionCount,
          }))
        )
      ),
    [visible, resolved, dateStr]
  );
  const row = (inst: DayInstance) => (
    <InstanceRow
      key={inst.id}
      instance={inst}
      times={timesOn(inst, dateStr)}
      todayStr={todayStr}
      onOpen={() => onOpenInstance(inst)}
      resolution={resolved.get(inst.id) ?? null}
      onResolve={onResolve}
      onUnresolve={onUnresolve}
      readOnly={readOnly}
      tagMap={tagMap}
      collective={collective}
      aggregate={aggregate}
      justAdded={inst.activity.id === justAdded}
      lastToday={inst.id === lastOne}
    />
  );
  return (
    <section
      id={`day-${dateStr}`}
      data-date={dateStr}
      className="flex flex-col gap-2 scroll-mt-2"
    >
      <h2 className="flex items-baseline gap-2 text-sm font-medium text-zinc-500">
        <span>{formatDateMedium(date)}</span>
        {isToday && (
          <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] text-white dark:bg-zinc-50 dark:text-zinc-900">
            Today
          </span>
        )}
        {both.length > 0 && (
          <span suppressHydrationWarning className="font-semibold text-amber-700 dark:text-amber-400">
            {Math.max(...both.map((c) => c.count))} at once{" "}
            {both
              .slice(0, 2)
              .map((c) => formatTime(toHhmm(c.from), timeFormat).replace(":00", ""))
              .join(" and ")}
          </span>
        )}
      </h2>

      {/* "Completed/Missed" dropdown, on days that have any (a row marked just now stays
          in its place, so nothing jumps). Native <details>/<summary> for
          accessibility + collapse-state with no client React state.
          Inside: two sub-tables (Completed, Missed) so the user can see
          what they did and what they actively gave up on, both bucketed
          to the day they were scheduled for (NOT to the click date).
          Each row is a button that opens the same ActivityModal a
          pending row opens — so you can revert a misclick (e.g. fix
          "completed" → "missed", add notes, etc.) the same way. */}
      {totalMarked > 0 && <details className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
        <summary className="-mx-3 -my-2 cursor-pointer px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
          Completed/Missed ({totalMarked})
        </summary>
        <div className="mt-2 flex flex-col gap-3">
          <MarkedTable
            kind="completed"
            items={completed}
            onOpen={onOpenInstance}
            onUnlabel={onDropdownUnlabel}
            readOnly={readOnly}
          />
          <MarkedTable
            kind="missed"
            items={missed}
            onOpen={onOpenInstance}
            onUnlabel={onDropdownUnlabel}
            readOnly={readOnly}
          />
        </div>
      </details>}
      {hours ? (
        <HoursDay
          dateStr={dateStr}
          todayStr={todayStr}
          visible={visible}
          completed={completed}
          missed={missed}
          resolved={resolved}
          spot={spot}
          justAdded={justAdded}
          first={first}
          tagMap={tagMap}
          readOnly={readOnly}
          onOpen={onOpenInstance}
        />
      ) : (
        visible.length > 0 && (
          <ul className="flex flex-col gap-2">{visible.map(row)}</ul>
        )
      )}

      {/* Inline "+ Add activity" — type a name directly and commit on
          Enter / tap-off / ✓. The circled "i" button opens the full
          NewActivityModal for everything the inline input can't capture
          (time, tags, rhythm, priority, on-grid, etc.). Hidden in the
          read-only friend view — you can't add to a friend's schedule. */}
      {!readOnly && (
        <InlineAddRow dateStr={dateStr} onOpenModal={() => onAdd(dateStr)} />
      )}
    </section>
  );
});

// ---------------------------------------------------------------------------
// MarkedTable — one sub-section inside the Completed/Missed dropdown.
// Each row is a button so a misclick can be reverted via the same modal
// that pending rows use.
// ---------------------------------------------------------------------------

function MarkedTable({
  kind,
  items,
  onOpen,
  onUnlabel,
  readOnly,
}: {
  kind: "completed" | "missed";
  items: DayMarkedItem[];
  onOpen: (inst: DayInstance) => void;
  onUnlabel: (id: string) => void;
  readOnly: boolean;
}) {
  const title = kind === "completed" ? "Completed" : "Missed";
  const headerCls =
    kind === "completed"
      ? "text-emerald-700 dark:text-emerald-300"
      : "text-red-700 dark:text-red-300";
  const swatch =
    kind === "completed"
      ? "bg-emerald-500"
      : "bg-red-500";

  if (items.length === 0) {
    return (
      <div>
        <p
          className={`text-[11px] font-medium ${headerCls}`}
        >
          {title} (0)
        </p>
        <p className="mt-1 text-xs italic text-zinc-500">None.</p>
      </div>
    );
  }

  return (
    <div>
      <p
        className={`text-[11px] font-medium ${headerCls}`}
      >
        {title} ({items.length})
      </p>
      <ul className="mt-1 flex flex-col gap-1">
        {items.map((it) => (
          <MarkedRow
            key={it.id}
            it={it}
            swatch={swatch}
            onOpen={onOpen}
            onUnlabel={onUnlabel}
            readOnly={readOnly}
          />
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MarkedRow — one row inside a MarkedTable. Split out into its own
// component so it can carry a per-row Comment modal state without
// hoisting a Map<id, boolean> up to the parent.
// ---------------------------------------------------------------------------

function MarkedRow({
  it,
  swatch,
  onOpen,
  onUnlabel,
  readOnly,
}: {
  it: DayMarkedItem;
  swatch: string;
  onOpen: (inst: DayInstance) => void;
  onUnlabel: (id: string) => void;
  readOnly: boolean;
}) {
  const [commentOpen, setCommentOpen] = useState(false);
  return (
    <li className="flex items-stretch gap-1">
      <button
        type="button"
        onClick={() => onOpen(it.instance)}
        title={
          readOnly
            ? "Tap to view details"
            : "Click to open — you can revert or edit"
        }
        className="flex min-w-0 flex-1 items-start gap-2 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-left text-xs transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
      >
        <span
          aria-hidden
          className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${swatch}`}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-zinc-800 dark:text-zinc-200">
            {it.instance.activity.name}
          </span>
          <span className="block truncate text-[11px] text-zinc-500">
            {summarizeRhythm(
              it.instance.activity.rhythm,
              it.instance.activity.scheduled_times
            )}
          </span>
          {it.instance.activity.notes && (
            <span className="block truncate text-[11px] text-zinc-500">
              {it.instance.activity.notes}
            </span>
          )}
          {/* Comment preview — the reflection the user (or shared owner)
              wrote about this occurrence. Truncates to one line here; the
              modal shows the full text and lets the owner edit. Owner-
              side surfaces highlight the comment with a subtle "italic
              quote" tone so it visually distinguishes from the notes
              lines above. */}
          {it.instance.comment && (
            <span className="mt-0.5 block truncate text-[11px] italic text-zinc-600 dark:text-zinc-400">
              “{it.instance.comment}”
            </span>
          )}
        </span>
      </button>
      {/* Owner-only: Comment (add / edit reflection). Hidden for
          read-only friend view — friends can view the comment via the
          preview above but can't edit. */}
      {!readOnly && (
        <button
          type="button"
          onClick={() => setCommentOpen(true)}
          title={
            it.instance.comment
              ? "Edit your reflection"
              : "Add a reflection — shared with anyone this activity is shared with"
          }
          className={`shrink-0 touch-manipulation rounded-md border px-2 text-[11px] font-medium transition-colors ${
            it.instance.comment
              ? "border-zinc-900 text-zinc-900 hover:bg-zinc-100 dark:border-zinc-50 dark:text-zinc-50 dark:hover:bg-zinc-900"
              : "border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
          }`}
        >
          {it.instance.comment ? "✓" : "Comment"}
        </button>
      )}
      {/* Quick revert — sends this occurrence back to pending (out of
          the dropdown, back into the active list) without opening the
          modal. Hidden in the read-only friend view, and on per-
          completion frequency rows where the all-or-nothing instance
          reset would wipe the user's other completions too (see
          DayMarkedItem.hideInlineUnlabel). */}
      {!readOnly && !it.hideInlineUnlabel && (
        <button
          type="button"
          onClick={() => onUnlabel(it.instanceId)}
          title="Tapped by accident? Revert to pending."
          className="shrink-0 touch-manipulation rounded-md border border-zinc-200 px-2 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
        >
          Unlabel
        </button>
      )}
      {commentOpen && (
        <CommentModal
          instanceId={it.instanceId}
          activityName={it.instance.activity.name}
          initialComment={it.instance.comment}
          onClose={() => setCommentOpen(false)}
        />
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Date / rhythm helpers (kept local so the file is self-contained).
// ---------------------------------------------------------------------------

/** Where a day is opened at: what was just added when that's far down, the hour being pointed
 *  out, else a few hours before now, else its top. */
function placeIn(container: HTMLElement, dateStr: string): HTMLElement | null {
  const day = container.querySelector<HTMLElement>(`#day-${cssEscape(dateStr)}`);
  const added = day?.querySelector<HTMLElement>("[data-just-added]");
  if (day && added)
    return added.getBoundingClientRect().top - day.getBoundingClientRect().top > container.clientHeight / 2 ? added : day;
  if (day?.querySelector(".just-added")) return day;
  return (
    day?.querySelector<HTMLElement>("[data-spot]") ?? day?.querySelector<HTMLElement>("[data-now-anchor]") ?? day
  );
}

function scrollContainerTo(
  container: HTMLDivElement | null,
  dateStr: string,
  behavior: ScrollBehavior = "auto"
) {
  if (!container) return;
  const target = placeIn(container, dateStr);
  if (!target) return;
  // Compute the target's offset relative to the container's scroll origin.
  const containerTop = container.getBoundingClientRect().top;
  const targetTop = target.getBoundingClientRect().top;
  const top = container.scrollTop + (targetTop - containerTop);
  // scrollTo({behavior:'smooth'}) on internal containers is hit-or-miss on
  // iOS Safari. Direct scrollTop assignment is universally supported.
  if (behavior === "smooth" && "scrollTo" in container) {
    try {
      container.scrollTo({ top, behavior: "smooth" });
      return;
    } catch {
      // fallthrough to assignment
    }
  }
  container.scrollTop = top;
}

// CSS.escape with a tiny fallback for older Safari.
function cssEscape(s: string): string {
  if (typeof CSS !== "undefined" && CSS.escape) return CSS.escape(s);
  return s.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function parseLocalDate(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return format(dt, "yyyy-MM-dd");
}

/** At either end of the list: load the next stretch of days. */
function MoreDays({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 shrink-0 rounded-md border border-dashed border-zinc-300 text-sm text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
    >
      {children}
    </button>
  );
}

/** "Mon, Dec 28"; the year is in the link back to the month. */
function labelShort(yyyyMmDd: string): string {
  return formatDateMedium(parseLocalDate(yyyyMmDd));
}

function formatDateMedium(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function visibleOnDay(
  inst: DayInstance,
  dayStr: string,
  todayStr: string
): boolean {
  // Auto-drop (migration 0059) was retired in favor of Auto-Complete
  // (migration 0065): a past-due Auto-Complete/Both occurrence is marked
  // completed by the dashboard backfill rather than hidden, so it moves to
  // the day's Completed dropdown on its own — no special drop rule here.
  const r = inst.activity.rhythm;
  if (r.type === "single") {
    // Overdue singles render on BOTH today AND their original
    // scheduled_for. Why both:
    //   - on today: the "still demanding attention" surface so the
    //     row keeps prodding the user from the current view.
    //   - on scheduled_for: so the "Unlabeled (N)" chip — which
    //     routes to the oldest pending's scheduled_for — actually
    //     lands the user on a section that contains the row. Without
    //     this, clicking the chip went to an empty past day for
    //     singles.
    // The day-list never has two distant days on screen at once, so
    // the duplication isn't visually confusing; if the user marks the
    // row complete/missed from either section, optimistic-hide +
    // revalidation drop it everywhere.
    if (inst.scheduled_for < todayStr) {
      return dayStr === todayStr || dayStr === inst.scheduled_for;
    }
    return inst.scheduled_for === dayStr;
  }
  if (r.type !== "frequency") return inst.scheduled_for === dayStr;

  // Frequency periods are anchored to scheduled_for and span
  // [scheduled_for, periodEnd). The user has the WHOLE period to hit
  // the goal — so:
  //   - While the period is still open (today < periodEnd) we render the
  //     row on today + every still-future day in the period. Past
  //     intermediate days inside the period drop away ("it displays on
  //     every day until the day passes and it goes away").
  //   - Once the period has closed (today >= periodEnd) and the instance
  //     is STILL pending, the row lands on the period's last day — the
  //     "due day" — as Unlabeled. Earlier days in that closed period
  //     stay empty: marking it Unlabeled on, say, day 1 of a week-long
  //     period would have nagged the user before the rhythm was
  //     actually due.
  const periodEnd = frequencyPeriodEnd(inst.scheduled_for, r);
  const dueDay = frequencyDueDay(inst.scheduled_for, r);
  if (todayStr >= periodEnd) {
    // Period over → only the due day renders the still-pending row.
    return dayStr === dueDay;
  }
  // Period open → today + every future day inside it. Anything strictly
  // before today drops away.
  if (dayStr < inst.scheduled_for) return false;
  if (dayStr < todayStr) return false;
  return dayStr <= dueDay;
}

function compareForDay(a: DayInstance, b: DayInstance, day: string): number {
  if (!!a.isPriority !== !!b.isPriority) return a.isPriority ? -1 : 1;
  const ta = timesOn(a, day)[0]?.start ?? "99:99";
  const tb = timesOn(b, day)[0]?.start ?? "99:99";
  if (ta !== tb) return ta.localeCompare(tb);
  const pa = a.activity.priority ?? 2;
  const pb = b.activity.priority ?? 2;
  if (pa !== pb) return pa - pb;
  return a.activity.name.localeCompare(b.activity.name);
}

