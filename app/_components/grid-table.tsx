"use client";

// ---------------------------------------------------------------------------
// GridTable — the actual table rendered by the Grid (habit-tracker) view.
//
// Layout per mode:
//   - Week:  one row of 7 cells per activity, cells capped at ~22px so the
//            whole row is one visual line (no wrapping). Glyphs visible.
//   - Month: a 7-COL row-major mini-calendar (Mon..Sun across, weeks down).
//            Days sit in their actual weekday columns — the most
//            intuitive layout for a calendar month. Cells ~14px square.
//   - Total: a 7-ROW column-major heatmap. Each column is a calendar
//            week (Mon..Sun top to bottom). Cells SCALE: capped at
//            ~12px each for new users (few weeks of history → bigger,
//            more legible squares) but shrink down to fit the
//            container for power users with hundreds of weeks. Row
//            height varies with cell size since cells stay square.
//
// Cells: aspect-square inside a grid whose total `maxWidth` is
// `weekCount * MAX_CELL_PX + gaps`. The grid is `1fr` columns, so
// when content fits within maxWidth cells are at the cap; when content
// exceeds the container width, cells shrink uniformly to fit. No
// horizontal scrollbars at typical user scales.
//
// Cell click — a pending cell opens the quick Complete / Missed / Open
// popover (GridQuickActions); a done/missed cell opens the ActivityModal.
// Read-only grids (friend / community) route clicks to onReadOnlyOpen.
// Hover  — custom 3-line tooltip: status / activity name / "DD Mon YYYY".
// Per-row slide toggle (replaces the old hide-footer): off collapses
// the row to just [name + toggle], on shows everything.
// ---------------------------------------------------------------------------

import { GoalBar, type GoalProgress } from "@/app/_components/goal-bar";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { formatStreakDisplay, type StreakMode } from "@/lib/domain/streak";
import { tagColorFor, tagDotClasses, type TagColor, type TagMap } from "@/lib/domain/tags";

import { ActivityModal } from "./activity-modal";
import { GridQuickActions, type QuickTarget } from "./grid-quick-actions";
import type { DayInstance } from "./day-list";
import { TagChipList } from "./tag-chip";

export type GridCellState =
  | "completed"
  | "missed"
  | "overdue"
  | "scheduled"
  | "not-scheduled"
  | "outside";

export type GridCell = {
  state: GridCellState;
  dateStr: string;
  instance: DayInstance | null;
};

export type GridRow = {
  /** activity.tags = tag NAMES; color resolved against the page-level tagMap. */
  activity: { id: string; name: string; tags: string[] };
  rhythmCategory: string;
  cells: GridCell[];
  pct: number | null;
  done: number;
  missed: number;
  unlabeled: number;
  /** done + missed + unlabeled. Excludes still-future scheduled cells.
   *  Used as the denominator of the success percentage and the "Most
   *  done" / "Least done" sort stages would have used it, but the
   *  days-column sort now uses `totalInPeriod` instead because the
   *  user wants "demand in the period regardless of state." */
  onTheHook: number;
  /** done + missed + unlabeled + still-future scheduled. The total
   *  count of cells where this activity was actually scheduled in
   *  the visible range — i.e., demand of this activity in the
   *  period, irrespective of completion outcome. Drives the days-
   *  column "Most scheduled in period" / "Least scheduled in period"
   *  sort stages. */
  totalInPeriod: number;
  /** The streak/accumulation VALUE for this activity's display mode:
   *  perfect-weeks count, perfect-months count, or lifetime completed
   *  count (for total + countdown). Also used as the success-column sort
   *  key's streak stage. */
  streak: number;
  /** How to render `streak` in the Success column (Settings → Streaks). */
  streakMode: StreakMode;
  /** Countdown target (only meaningful when streakMode === "countdown"). */
  streakGoal: number | null;
  /** Calendar goal progress for the CURRENT period (migration 0083), or
   *  null/absent when the activity has no goal. */
  goal?: GoalProgress | null;
};

export type DateCol = { date: Date; dateStr: string };

export type GridMode = "week" | "month" | "total";

/**
 * Sort state — driven by clicking the table's column headers (no
 * dropdown). Each column cycles through its own set of "stages" and
 * resets to default after the last stage.
 *
 *   activity: 1 = A→Z,     2 = Z→A
 *   days:     1 = most in period (onTheHook, regardless of state),
 *             2 = least in period,
 *             3 = most completed,
 *             4 = most missed
 *   type:     1..N = each distinct rhythm category goes to the top,
 *             in alphabetical order. N = number of distinct categories
 *             in the current row set.
 *   success:  1 = success high, 2 = success low,
 *             3 = streak high,  4 = streak low.
 *
 * Right-clicking a header opens a menu listing every stage explicitly
 * for users who'd rather pick than cycle. The menu's "Default" entry
 * clears the sort.
 */
export type GridSortColumn = "activity" | "days" | "type" | "success";
export type SortState = { column: GridSortColumn; stage: number } | null;

// Cell-size caps per mode (pixels). MAX cell width; actual size is
// min(cap, container_width / cols). Total uses a hard cap so the
// heatmap scales for long histories (tiny squares for power users,
// bigger for new users). Week and Month don't cap — they let cells
// fill the entire available column horizontally via `1fr` columns.
const TOTAL_CELL_MAX_PX = 12;
const WEEK_CELL_GAP_PX = 4;
const MONTH_CELL_GAP_PX = 4;
const TOTAL_CELL_GAP_PX = 1;

// Week/Month cells use this aspect ratio. Week stays square. Month
// uses a wide-rectangle shape so a 5-week calendar grid doesn't tower
// to a 200+px row height; the row stays compact and more activities
// fit on-screen. (Total sizes its cells via the grid's own aspect-ratio
// — see TotalTable — so it needs no per-cell aspect.)
const WEEK_CELL_ASPECT = "aspect-square";
const MONTH_CELL_ASPECT = "aspect-[2/1]"; // 2:1, wider than tall

// Sticky-thead offset. Since the app-shell refactor the DashboardHeader +
// ViewSwitcher live OUTSIDE the scroll container (the ViewSwitcher is pinned
// at the BOTTOM now), so the only thing stacked above the thead inside the
// scroll region is the GridSection's sticky navigator (pinned at top-0,
// ~70px / 4.4rem tall incl. its py-2). The thead pins just below it. If the
// navigator's height changes, retune this to match (keep it ≥ the nav height
// so the top activity row isn't hidden behind the header).
const STICKY_THEAD_TOP = "top-[4.5rem]";

// ---------------------------------------------------------------------------

export function GridTable({
  mode,
  rows,
  dateCols,
  todayStr,
  rangeLabel,
  singlesDone,
  singlesTotal,
  singles,
  userId,
  tagMap,
  readOnly = false,
  highlightActivityId = null,
  onReadOnlyOpen,
  showStats = true,
  statsAccuracy = true,
}: {
  mode: GridMode;
  rows: GridRow[];
  dateCols: DateCol[];
  todayStr: string;
  rangeLabel: string;
  singlesDone: number;
  singlesTotal: number;
  /** Every one-time activity instance in range, expanded under the banner. */
  singles: DayInstance[];
  userId: string;
  /** Show the "Total count" line in the Success column (Settings →
   *  Streaks). Default true. */
  showStats?: boolean;
  /** When showStats is true: accuracy (X/Y · %) vs just the number. */
  statsAccuracy?: boolean;
  /** Name → color lookup; threaded into the per-row Tags popover and
   *  the ActivityModal opened from a clicked cell. */
  tagMap: TagMap;
  /** Read-only mode (friend view). Cells/singles don't open the owner's
   *  mutation modal — clicks are inert. Sort + row hide still work since
   *  they're view-only. Default false keeps the dashboard unchanged. */
  readOnly?: boolean;
  /** When set, the row for this activity gets a brief highlight tint
   *  (used when arriving from a friend-reminder notification link). */
  highlightActivityId?: string | null;
  /** In read-only mode, clicking a cell/single calls this (instead of the
   *  owner-only mutation modal) so the friend view can open its own
   *  read-only detail. */
  onReadOnlyOpen?: (inst: DayInstance) => void;
}) {
  const [openInstance, setOpenInstance] = useState<DayInstance | null>(null);
  // In read-only mode, route cell clicks to the friend view's read-only
  // detail (or a no-op) — never the owner-only Complete/Edit/Drop modal.
  const handleOpenInstance = readOnly
    ? onReadOnlyOpen ?? (() => {})
    : setOpenInstance;
  // Quick popover for pending cells + instant recolor of what it resolved
  // (dropped once fresh rows arrive from the router.refresh()).
  const [quick, setQuick] = useState<QuickTarget | null>(null);
  const [resolved, setResolved] = useState<Record<string, "completed" | "missed">>({});
  const [resolvedFor, setResolvedFor] = useState(rows);
  if (resolvedFor !== rows) {
    setResolvedFor(rows);
    setResolved({});
  }
  const handleCellOpen = (inst: DayInstance, rect?: DOMRect) => {
    if (!readOnly && rect && inst.status === "pending" && !resolved[inst.id]) {
      setQuick({ instance: inst, rect });
    } else {
      handleOpenInstance(inst);
    }
  };
  const { off, toggle } = useRowOffSet(userId);

  // ---- Click-to-sort state ----------------------------------------------
  const [sort, setSort] = useState<SortState>(null);
  // ---- Group-by-tag (opt-in; default off keeps the flat list) -----------
  // Remembered per browser (shared by personal / friend / community grids).
  const groupByTag = usePref(GROUP_BY_TAG_KEY) === "1";
  const tagColors = usePref(TAG_COLORS_KEY) === "1";
  // The Week header lines up with its cells, so the chain is for longer ranges.
  const chain = usePref(CHAIN_KEY) === "1" && mode !== "week";
  const collapsedRaw = usePref(COLLAPSED_KEY);
  const gridPrefs = useMemo(() => {
    const collapsed = parseCollapsed(collapsedRaw);
    return {
      collapsed,
      toggleCollapsed: (label: string) =>
        writePref(
          COLLAPSED_KEY,
          JSON.stringify(
            collapsed.includes(label) ? collapsed.filter((x) => x !== label) : [...collapsed, label]
          )
        ),
      doneColor: (tags: string[]) => (tagColors && tags[0] ? tagColorFor(tags[0], tagMap) : null),
      chain,
    };
  }, [collapsedRaw, tagColors, tagMap, chain]);
  // Right-click context menu — coordinates + which column requested it.
  // Closed by clicking outside (window-level listener inside the menu
  // component itself).
  const [contextMenu, setContextMenu] = useState<{
    column: GridSortColumn;
    x: number;
    y: number;
  } | null>(null);

  // Distinct rhythm categories in the visible row set, alphabetically
  // sorted. Drives both the cycle length for the Type column and the
  // labels shown in its right-click menu.
  const typeStages = useMemo(
    () => Array.from(new Set(rows.map((r) => r.rhythmCategory))).sort(),
    [rows]
  );

  function sortMax(col: GridSortColumn): number {
    switch (col) {
      case "activity":
        return 2;
      case "days":
        // 1 most in period, 2 least in period, 3 most completed, 4 most missed
        return 4;
      case "type":
        return Math.max(1, typeStages.length); // at least 1 so cycling doesn't no-op
      case "success":
        return 4;
    }
  }

  function cycleSort(column: GridSortColumn) {
    setSort((prev) => {
      const max = sortMax(column);
      if (!prev || prev.column !== column) {
        return { column, stage: 1 };
      }
      const next = prev.stage + 1;
      if (next > max) return null; // back to default
      return { column, stage: next };
    });
  }

  function setSortDirect(column: GridSortColumn, stage: number | null) {
    if (stage === null || stage === 0) setSort(null);
    else setSort({ column, stage });
    setContextMenu(null);
  }

  function openContextMenu(column: GridSortColumn, e: React.MouseEvent) {
    e.preventDefault();
    setContextMenu({ column, x: e.clientX, y: e.clientY });
  }

  // ---- Apply filter (filtering happens upstream in GridSection now;
  // GridTable just receives the already-filtered rows via `rows`) AND
  // sort. -----------------------------------------------------------------
  const visibleRows = useMemo(() => {
    if (!sort) return rows;
    const arr = [...rows];
    if (sort.column === "activity") {
      arr.sort((a, b) => a.activity.name.localeCompare(b.activity.name));
      if (sort.stage === 2) arr.reverse();
    } else if (sort.column === "days") {
      // 1 = most scheduled in period (totalInPeriod = done + missed +
      //     unlabeled + still-future-scheduled). "Regardless of completion
      //     state" per the user's spec — this answers "which activities
      //     are most demanding this period?" The earlier version used
      //     `onTheHook` (excludes future-scheduled) which produced random-
      //     looking outliers for any activity whose period stretched past
      //     today.
      // 2 = least in period (same metric, reversed)
      // 3 = most completed (sort by `done` desc)
      // 4 = most missed (sort by `missed` desc)
      switch (sort.stage) {
        case 1:
          arr.sort((a, b) => b.totalInPeriod - a.totalInPeriod);
          break;
        case 2:
          arr.sort((a, b) => a.totalInPeriod - b.totalInPeriod);
          break;
        case 3:
          arr.sort((a, b) => b.done - a.done);
          break;
        case 4:
          arr.sort((a, b) => b.missed - a.missed);
          break;
      }
    } else if (sort.column === "type") {
      const target = typeStages[sort.stage - 1];
      arr.sort((a, b) => {
        const aMatch = a.rhythmCategory === target;
        const bMatch = b.rhythmCategory === target;
        if (aMatch !== bMatch) return aMatch ? -1 : 1;
        return a.activity.name.localeCompare(b.activity.name);
      });
    } else if (sort.column === "success") {
      switch (sort.stage) {
        case 1:
          arr.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
          break;
        case 2:
          arr.sort(
            (a, b) =>
              (a.pct ?? Number.POSITIVE_INFINITY) -
              (b.pct ?? Number.POSITIVE_INFINITY)
          );
          break;
        case 3:
          arr.sort((a, b) => b.streak - a.streak);
          break;
        case 4:
          arr.sort((a, b) => a.streak - b.streak);
          break;
      }
    }
    return arr;
  }, [rows, sort, typeStages]);

  // Hidden rows always sink to the bottom of the list, BELOW any column
  // sort, so the active set stays clean and uncluttered. Their relative
  // order is preserved from visibleRows for predictability.
  const orderedRows = useMemo(() => {
    if (off.size === 0) return visibleRows;
    const shown: GridRow[] = [];
    const hidden: GridRow[] = [];
    for (const r of visibleRows) {
      (off.has(r.activity.id) ? hidden : shown).push(r);
    }
    return [...shown, ...hidden];
  }, [visibleRows, off]);

  const headerControls = {
    sort,
    cycleSort,
    onContextMenu: openContextMenu,
  };

  return (
    <ResolvedContext.Provider value={resolved}>
    <GridPrefsContext.Provider value={gridPrefs}>
      {rows.length > 0 && (
        <div className="mb-1 flex justify-end gap-1.5">
          {(
            [
              ...(mode === "week" ? [] : [[CHAIN_KEY, chain, "Chain"] as const]),
              [TAG_COLORS_KEY, tagColors, "Tag colors"],
              [GROUP_BY_TAG_KEY, groupByTag, "Group by tag"],
            ] as const
          ).map(([key, on, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => writePref(key, on ? null : "1")}
              aria-pressed={on}
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                on
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-200 p-6 text-center text-sm text-zinc-500 dark:border-zinc-800">
          No rhythmic activities match the current view. Adjust the tag
          filter above, or add a new activity.
        </p>
      ) : mode === "week" ? (
        <WeekTable
          rows={orderedRows}
          groupByTag={groupByTag}
          dateCols={dateCols}
          todayStr={todayStr}
          off={off}
          onToggle={toggle}
          onOpenInstance={handleCellOpen}
          tagMap={tagMap}
          headerControls={headerControls}
          highlightActivityId={highlightActivityId}
          showStats={showStats}
          statsAccuracy={statsAccuracy}
        />
      ) : mode === "month" ? (
        <MonthTable
          rows={orderedRows}
          groupByTag={groupByTag}
          dateCols={dateCols}
          todayStr={todayStr}
          off={off}
          onToggle={toggle}
          onOpenInstance={handleCellOpen}
          tagMap={tagMap}
          headerControls={headerControls}
          highlightActivityId={highlightActivityId}
          showStats={showStats}
          statsAccuracy={statsAccuracy}
        />
      ) : (
        <TotalTable
          rows={orderedRows}
          groupByTag={groupByTag}
          dateCols={dateCols}
          todayStr={todayStr}
          off={off}
          onToggle={toggle}
          onOpenInstance={handleCellOpen}
          tagMap={tagMap}
          headerControls={headerControls}
          highlightActivityId={highlightActivityId}
          showStats={showStats}
          statsAccuracy={statsAccuracy}
        />
      )}

      <SinglesBanner
        done={singlesDone}
        total={singlesTotal}
        rangeLabel={rangeLabel}
        singles={singles}
        onOpenInstance={handleOpenInstance}
      />

      <GridLegend />

      {quick && (
        <GridQuickActions
          target={quick}
          todayStr={todayStr}
          onClose={() => setQuick(null)}
          onOpenFull={setOpenInstance}
          onResolved={(id, status) => setResolved((r) => ({ ...r, [id]: status }))}
        />
      )}

      {openInstance && (
        <ActivityModal
          instance={openInstance}
          todayStr={todayStr}
          onClose={() => setOpenInstance(null)}
          tagMap={tagMap}
        />
      )}

      {contextMenu && (
        <SortContextMenu
          state={contextMenu}
          typeStages={typeStages}
          onPick={setSortDirect}
          onClose={() => setContextMenu(null)}
        />
      )}
    </GridPrefsContext.Provider>
    </ResolvedContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Per-user localStorage-backed off-set (rows toggled to "off").
// Same key the previous "hidden" set used.
// ---------------------------------------------------------------------------

const OFF_CHANGE_EVENT = "mission-grid-off-changed";
const EMPTY_OFF: ReadonlySet<string> = new Set();

function useRowOffSet(userId: string) {
  const key = `mission-grid-hidden:${userId}`;
  const cacheRef = useRef<{ raw: string | null; set: ReadonlySet<string> }>({
    raw: null,
    set: EMPTY_OFF,
  });

  const subscribe = useCallback((cb: () => void) => {
    if (typeof window === "undefined") return () => {};
    window.addEventListener(OFF_CHANGE_EVENT, cb);
    window.addEventListener("storage", cb);
    return () => {
      window.removeEventListener(OFF_CHANGE_EVENT, cb);
      window.removeEventListener("storage", cb);
    };
  }, []);

  const getSnapshot = useCallback((): ReadonlySet<string> => {
    if (typeof window === "undefined") return EMPTY_OFF;
    const raw = window.localStorage.getItem(key);
    if (raw === cacheRef.current.raw) return cacheRef.current.set;
    let set: ReadonlySet<string> = EMPTY_OFF;
    if (raw) {
      try {
        const arr = JSON.parse(raw) as unknown;
        if (Array.isArray(arr)) {
          set = new Set(arr.filter((v): v is string => typeof v === "string"));
        }
      } catch {
        // Corrupt JSON — pretend empty rather than crash.
      }
    }
    cacheRef.current = { raw, set };
    return set;
  }, [key]);

  const off = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_OFF);

  function toggle(id: string) {
    const next = new Set(off);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      window.localStorage.setItem(key, JSON.stringify(Array.from(next)));
      window.dispatchEvent(new Event(OFF_CHANGE_EVENT));
    } catch {
      // Quota / privacy mode — best-effort.
    }
  }

  return { off, toggle };
}

// ---------------------------------------------------------------------------
// Tag grouping — optional. Each table renders a flat list of GridItems: a
// group-header row before each tag bucket, then that bucket's activity rows.
// Grouping is by PRIMARY tag (first tag), alphabetical, with a "No tag" bucket
// last; within a bucket the incoming row order is preserved (so column sorts
// still apply inside each group). All three tables have 4 columns, so a header
// spans colSpan=4 uniformly.
// ---------------------------------------------------------------------------

type GridItem =
  | { kind: "header"; label: string; count: number }
  | { kind: "row"; row: GridRow };

const NO_TAG_LABEL = "No tag";

// Display preferences — localStorage-backed, like other view prefs, and shared
// by the personal / friend / community grids in this browser.
const GROUP_BY_TAG_KEY = "mission-grid-group-by-tag"; // "1" = on
const COLLAPSED_KEY = "mission-grid-collapsed-tags"; // JSON string[]
const TAG_COLORS_KEY = "mission-grid-tag-colors"; // "1" = on
const CHAIN_KEY = "mission-grid-chain"; // "1" = on (Month / Total / Custom)
const GRID_PREF_EVENT = "mission:grid-pref-changed";
function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writePref(key: string, v: string | null) {
  try {
    if (v !== null) window.localStorage.setItem(key, v);
    else window.localStorage.removeItem(key);
  } catch {}
  window.dispatchEvent(new Event(GRID_PREF_EVENT));
}
function subscribePrefs(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  window.addEventListener(GRID_PREF_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(GRID_PREF_EVENT, cb);
  };
}
function usePref(key: string): string | null {
  return useSyncExternalStore(
    subscribePrefs,
    () => readPref(key),
    () => null
  );
}
function parseCollapsed(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Collapsed tag groups + the optional "done cells in the tag's color" mode. */
const GridPrefsContext = createContext<{
  collapsed: string[];
  toggleCollapsed: (label: string) => void;
  /** null = the normal green. */
  doneColor: (tags: string[]) => TagColor | null;
  chain: boolean;
}>({ collapsed: [], toggleCollapsed: () => {}, doneColor: () => null, chain: false });

function buildGridItems(rows: GridRow[], groupByTag: boolean, collapsed: string[]): GridItem[] {
  if (!groupByTag) return rows.map((row) => ({ kind: "row" as const, row }));

  const buckets = new Map<string, GridRow[]>();
  for (const row of rows) {
    const key = row.activity.tags[0] ?? NO_TAG_LABEL;
    const arr = buckets.get(key);
    if (arr) arr.push(row);
    else buckets.set(key, [row]);
  }
  const keys = Array.from(buckets.keys()).sort((a, b) => {
    // "No tag" always sinks to the bottom.
    if (a === NO_TAG_LABEL) return 1;
    if (b === NO_TAG_LABEL) return -1;
    return a.localeCompare(b);
  });
  const items: GridItem[] = [];
  for (const k of keys) {
    const group = buckets.get(k) ?? [];
    items.push({ kind: "header", label: k, count: group.length });
    if (collapsed.includes(k)) continue;
    for (const row of group) items.push({ kind: "row", row });
  }
  return items;
}

// ---------------------------------------------------------------------------
// ChainCells — "don't break the chain": only the days the activity was due,
// in order. Done days are interlocking links; a missed day is a visible break.
// ---------------------------------------------------------------------------
function ChainCells({
  row,
  onOpen,
}: {
  row: GridRow;
  onOpen: (i: DayInstance, rect?: DOMRect) => void;
}) {
  const justResolved = useContext(ResolvedContext);
  const { doneColor } = useContext(GridPrefsContext);
  const due = row.cells
    .map((c) => ({ ...c, state: (c.instance && justResolved[c.instance.id]) || c.state }))
    .filter((c) => c.state !== "outside" && c.state !== "not-scheduled");
  const color = doneColor(row.activity.tags) ?? "emerald";
  return (
    <div className="flex flex-wrap items-center gap-y-1 py-1 pl-1">
      {due.map((c, i) => {
        const linked = c.state === "completed" && due[i - 1]?.state === "completed";
        const label =
          c.state === "completed"
            ? "Completed"
            : c.state === "missed"
              ? "Missed"
              : c.state === "overdue"
                ? "Unlabeled"
                : "Scheduled";
        return (
          <button
            key={c.dateStr}
            type="button"
            disabled={!c.instance}
            onClick={(e) => c.instance && onOpen(c.instance, e.currentTarget.getBoundingClientRect())}
            title={`${label} · ${formatDateDmy(c.dateStr)}`}
            aria-label={`${label} — ${row.activity.name} on ${c.dateStr}`}
            className={`flex h-4 shrink-0 items-center justify-center ${linked ? "-ml-1.5" : ""} ${
              c.state === "missed" ? "w-4" : "w-5"
            }`}
          >
            {c.state === "completed" ? (
              // Ring = the tag color behind a cut-out in the page color.
              <span className={`flex h-3 w-5 items-center justify-center rounded-full ${tagDotClasses(color)}`}>
                <span className="h-1.5 w-3.5 rounded-full bg-white dark:bg-zinc-950" />
              </span>
            ) : c.state === "missed" ? (
              <span className="text-[11px] font-bold leading-none text-red-500">✗</span>
            ) : (
              <span
                className={`h-3 w-[1.125rem] rounded-full border border-dashed ${
                  c.state === "overdue" ? "border-amber-500" : "border-zinc-300 dark:border-zinc-700"
                }`}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function TagGroupHeaderRow({ label, count }: { label: string; count: number }) {
  const { collapsed, toggleCollapsed } = useContext(GridPrefsContext);
  const open = !collapsed.includes(label);
  return (
    <tr>
      <td
        colSpan={4}
        className="border-b border-zinc-200 bg-zinc-50 text-left dark:border-zinc-800 dark:bg-zinc-900"
      >
        <button
          type="button"
          onClick={() => toggleCollapsed(label)}
          aria-expanded={open}
          className="flex w-full items-center gap-1 px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <span aria-hidden className="w-3">{open ? "▾" : "▸"}</span>
          {label} ({count})
        </button>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// WeekTable — single row of 7 cells, capped so the whole row is one line.
// ---------------------------------------------------------------------------

function WeekTable({
  rows,
  groupByTag,
  dateCols,
  todayStr,
  off,
  onToggle,
  onOpenInstance,
  tagMap,
  headerControls,
  highlightActivityId,
  showStats,
  statsAccuracy,
}: {
  rows: GridRow[];
  groupByTag: boolean;
  dateCols: DateCol[];
  todayStr: string;
  off: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpenInstance: (i: DayInstance, rect?: DOMRect) => void;
  tagMap: TagMap;
  /** Sort state + handlers wired into the column headers. Same object
   *  passed to every table renderer; the table's headers consume it. */
  headerControls: {
    sort: SortState;
    cycleSort: (column: GridSortColumn) => void;
    onContextMenu: (column: GridSortColumn, e: React.MouseEvent) => void;
  };
  highlightActivityId: string | null;
  showStats: boolean;
  statsAccuracy: boolean;
}) {
  const { collapsed } = useContext(GridPrefsContext);
  // Cells fill the entire Activity-cells column horizontally via 1fr.
  // No hard cap — the column's auto width drives cell size. With
  // aspect-square cells AND name col line-clamp-1, the row stays
  // roughly one cell tall, regardless of name length.
  const gridStyle: React.CSSProperties = {
    gap: `${WEEK_CELL_GAP_PX}px`,
  };

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
      <colgroup>
        <col className="w-[6rem] sm:w-[8rem]" />
        <col className="w-[3rem] sm:w-[4.5rem]" />
        <col />
        <col className="w-[3.5rem] sm:w-[5.5rem]" />
      </colgroup>
      <thead>
        <tr>
          <SortableTH column="activity" controls={headerControls}>
            Activity
          </SortableTH>
          <SortableTH column="type" controls={headerControls}>
            Type
          </SortableTH>
          <SortableTH column="days" controls={headerControls}>
            <div className="grid grid-cols-7" style={gridStyle}>
              {dateCols.map((c) => (
                <div
                  key={c.dateStr}
                  className={`text-center text-[10px] leading-tight ${
                    c.dateStr === todayStr
                      ? "font-semibold text-zinc-900 dark:text-zinc-50"
                      : "text-zinc-500"
                  }`}
                >
                  <div className="uppercase tracking-wide">
                    {c.date.toLocaleDateString(undefined, { weekday: "narrow" })}
                  </div>
                  <div>{c.date.getDate()}</div>
                </div>
              ))}
            </div>
          </SortableTH>
          <SortableTH
            column="success"
            controls={headerControls}
            className="text-center"
          >
            Success
          </SortableTH>
        </tr>
      </thead>
      <tbody>
        {buildGridItems(rows, groupByTag, collapsed).map((it) => {
          if (it.kind === "header") {
            return (
              <TagGroupHeaderRow
                key={`h-${it.label}`}
                label={it.label}
                count={it.count}
              />
            );
          }
          const row = it.row;
          const isOff = off.has(row.activity.id);
          return (
            <tr
              key={row.activity.id}
              className={rowHighlightClass(row.activity.id, highlightActivityId)}
            >
              <NameCell
                row={row}
                isOff={isOff}
                onToggle={onToggle}
                linesMax={2}
              />
              {isOff ? (
                <CollapsedRow span={3} />
              ) : (
                <>
                  <TypeCell row={row} tagMap={tagMap} />
                  <td className="border-b border-zinc-100 px-1 py-0.5 align-middle dark:border-zinc-900">
                    <div className="grid grid-cols-7" style={gridStyle}>
                      {row.cells.map((cell) => (
                        <CellButton
                          key={cell.dateStr}
                          cell={cell}
                          todayStr={todayStr}
                          activityName={row.activity.name}
                          tags={row.activity.tags}
                          showGlyph={true}
                          aspectClass={WEEK_CELL_ASPECT}
                          onOpen={onOpenInstance}
                        />
                      ))}
                    </div>
                  </td>
                  <SuccessCell
                    row={row}
                    showStats={showStats}
                    statsAccuracy={statsAccuracy}
                  />
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// MonthTable — 7-COL row-major calendar grid. Days in their actual
// weekday columns (Mon..Sun). Padded so the 1st of the month lines up.
// ---------------------------------------------------------------------------

function MonthTable({
  rows,
  groupByTag,
  dateCols,
  todayStr,
  off,
  onToggle,
  onOpenInstance,
  tagMap,
  headerControls,
  highlightActivityId,
  showStats,
  statsAccuracy,
}: {
  rows: GridRow[];
  groupByTag: boolean;
  dateCols: DateCol[];
  todayStr: string;
  off: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpenInstance: (i: DayInstance, rect?: DOMRect) => void;
  tagMap: TagMap;
  /** Sort state + handlers wired into the column headers. Same object
   *  passed to every table renderer; the table's headers consume it. */
  headerControls: {
    sort: SortState;
    cycleSort: (column: GridSortColumn) => void;
    onContextMenu: (column: GridSortColumn, e: React.MouseEvent) => void;
  };
  highlightActivityId: string | null;
  showStats: boolean;
  statsAccuracy: boolean;
}) {
  const { collapsed, chain } = useContext(GridPrefsContext);
  const padBefore = dateCols.length > 0 ? mondayPad(dateCols[0].date) : 0;

  // Like Week: 1fr cells with aspect-square fill the column horizontally.
  // For a 5-week month at ~336px col width that's ~44px square cells —
  // big, distinct, calendar-y.
  const gridStyle: React.CSSProperties = {
    gap: `${MONTH_CELL_GAP_PX}px`,
  };

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
      <colgroup>
        <col className="w-[6rem] sm:w-[8rem]" />
        <col className="w-[3rem] sm:w-[4.5rem]" />
        <col />
        <col className="w-[3.5rem] sm:w-[5.5rem]" />
      </colgroup>
      <thead>
        <tr>
          <SortableTH column="activity" controls={headerControls}>
            Activity
          </SortableTH>
          <SortableTH column="type" controls={headerControls}>
            Type
          </SortableTH>
          <SortableTH column="days" controls={headerControls}>
            <div className="grid grid-cols-7" style={gridStyle}>
              {(chain ? ["Days"] : ["M", "T", "W", "T", "F", "S", "S"]).map((d, i) => (
                <div
                  key={i}
                  className="text-center text-[10px] font-medium text-zinc-400"
                >
                  {d}
                </div>
              ))}
            </div>
          </SortableTH>
          <SortableTH
            column="success"
            controls={headerControls}
            className="text-center"
          >
            Success
          </SortableTH>
        </tr>
      </thead>
      <tbody>
        {buildGridItems(rows, groupByTag, collapsed).map((it) => {
          if (it.kind === "header") {
            return (
              <TagGroupHeaderRow
                key={`h-${it.label}`}
                label={it.label}
                count={it.count}
              />
            );
          }
          const row = it.row;
          const isOff = off.has(row.activity.id);
          return (
            <tr
              key={row.activity.id}
              className={rowHighlightClass(row.activity.id, highlightActivityId)}
            >
              <NameCell
                row={row}
                isOff={isOff}
                onToggle={onToggle}
                linesMax={3}
              />
              {isOff ? (
                <CollapsedRow span={3} />
              ) : (
                <>
                  <TypeCell row={row} tagMap={tagMap} />
                  {/* Month cells use a wider-than-tall aspect ratio so the
                      mini-calendar block doesn't tower over the rest of
                      the row. 5 weeks at 2:1 cells (~44 × 22 px) = ~120px
                      row height instead of the ~230px that aspect-square
                      cells would produce. */}
                  <td className="border-b border-zinc-100 px-1 py-0.5 align-top dark:border-zinc-900">
                    {chain ? (
                      <ChainCells row={row} onOpen={onOpenInstance} />
                    ) : (
                    <div className="grid grid-cols-7" style={gridStyle}>
                      {Array.from({ length: padBefore }, (_, i) => (
                        <div
                          key={`pad-${i}`}
                          className={MONTH_CELL_ASPECT}
                        />
                      ))}
                      {row.cells.map((cell) => (
                        <CellButton
                          key={cell.dateStr}
                          cell={cell}
                          todayStr={todayStr}
                          activityName={row.activity.name}
                          tags={row.activity.tags}
                          showGlyph={true}
                          aspectClass={MONTH_CELL_ASPECT}
                          onOpen={onOpenInstance}
                        />
                      ))}
                    </div>
                    )}
                  </td>
                  <SuccessCell
                    row={row}
                    showStats={showStats}
                    statsAccuracy={statsAccuracy}
                  />
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// TotalTable — 7-ROW column-major heatmap that SCALES.
//
// Each column = one calendar week (Mon..Sun top to bottom). The grid's
// maxWidth = weekCount * MAX_CELL_PX, with `1fr` columns inside — so:
//   - For new users (few weeks): the strip is naturally narrow at the
//     cap, cells sit at MAX_CELL_PX → big, legible.
//   - For long histories: cells shrink uniformly to fit the container
//     width, no horizontal scrollbar.
// Outside days (activity not yet started / already ended) are hidden
// entirely — Total reads as pure history.
// ---------------------------------------------------------------------------

function TotalTable({
  rows,
  groupByTag,
  dateCols,
  todayStr,
  off,
  onToggle,
  onOpenInstance,
  tagMap,
  headerControls,
  highlightActivityId,
  showStats,
  statsAccuracy,
}: {
  rows: GridRow[];
  groupByTag: boolean;
  dateCols: DateCol[];
  todayStr: string;
  off: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpenInstance: (i: DayInstance, rect?: DOMRect) => void;
  tagMap: TagMap;
  /** Sort state + handlers wired into the column headers. Same object
   *  passed to every table renderer; the table's headers consume it. */
  headerControls: {
    sort: SortState;
    cycleSort: (column: GridSortColumn) => void;
    onContextMenu: (column: GridSortColumn, e: React.MouseEvent) => void;
  };
  highlightActivityId: string | null;
  showStats: boolean;
  statsAccuracy: boolean;
}) {
  const { collapsed, chain } = useContext(GridPrefsContext);
  const padBefore = dateCols.length > 0 ? mondayPad(dateCols[0].date) : 0;
  const totalWithStart = padBefore + dateCols.length;
  const padAfter = (7 - (totalWithStart % 7)) % 7;
  const weekCount = (totalWithStart + padAfter) / 7;
  const stripMaxWidthPx =
    weekCount * TOTAL_CELL_MAX_PX +
    Math.max(0, weekCount - 1) * TOTAL_CELL_GAP_PX;

  const headerLabel =
    dateCols.length > 0
      ? `${formatMonthYearShort(dateCols[0].date)} → today`
      : "";

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
      <colgroup>
        <col className="w-[6rem] sm:w-[8rem]" />
        <col className="w-[3rem] sm:w-[4.5rem]" />
        <col />
        <col className="w-[3.5rem] sm:w-[5.5rem]" />
      </colgroup>
      <thead>
        <tr>
          <SortableTH column="activity" controls={headerControls}>
            Activity
          </SortableTH>
          <SortableTH column="type" controls={headerControls}>
            Type
          </SortableTH>
          <SortableTH
            column="days"
            controls={headerControls}
            className="text-left text-[10px] text-zinc-400"
          >
            {headerLabel}
          </SortableTH>
          <SortableTH
            column="success"
            controls={headerControls}
            className="text-center"
          >
            Success
          </SortableTH>
        </tr>
      </thead>
      <tbody>
        {buildGridItems(rows, groupByTag, collapsed).map((it) => {
          if (it.kind === "header") {
            return (
              <TagGroupHeaderRow
                key={`h-${it.label}`}
                label={it.label}
                count={it.count}
              />
            );
          }
          const row = it.row;
          const isOff = off.has(row.activity.id);
          return (
            <tr
              key={row.activity.id}
              className={rowHighlightClass(row.activity.id, highlightActivityId)}
            >
              <NameCell
                row={row}
                isOff={isOff}
                onToggle={onToggle}
                linesMax={2}
              />
              {isOff ? (
                <CollapsedRow span={3} />
              ) : (
                <>
                  <TypeCell row={row} tagMap={tagMap} />
                  <td className="border-b border-zinc-100 px-1 py-0.5 align-top dark:border-zinc-900">
                    {/* aspect-ratio lives on the GRID (weekCount:7), with
                        7 equal 1fr rows, instead of aspect-square on each
                        cell with `auto` rows. That gave the grid an
                        indefinite height whose rows could balloon and spill
                        into the next activity's row. Now the strip's height
                        is fixed at width x 7/weekCount (<= ~7 cells tall),
                        so it stays confined and the cells stay square. */}
                    {chain ? (
                      <ChainCells row={row} onOpen={onOpenInstance} />
                    ) : (
                    <div
                      className="grid w-full"
                      style={{
                        gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))`,
                        gridTemplateRows: "repeat(7, minmax(0, 1fr))",
                        gridAutoFlow: "column",
                        gap: `${TOTAL_CELL_GAP_PX}px`,
                        maxWidth: `${stripMaxWidthPx}px`,
                        aspectRatio: `${weekCount} / 7`,
                      }}
                    >
                      {Array.from({ length: padBefore }, (_, i) => (
                        <div key={`pad-b-${i}`} />
                      ))}
                      {row.cells.map((cell) => (
                        <CellButton
                          key={cell.dateStr}
                          cell={cell}
                          todayStr={todayStr}
                          activityName={row.activity.name}
                          tags={row.activity.tags}
                          showGlyph={false}
                          aspectClass=""
                          onOpen={onOpenInstance}
                        />
                      ))}
                      {Array.from({ length: padAfter }, (_, i) => (
                        <div key={`pad-a-${i}`} />
                      ))}
                    </div>
                    )}
                  </td>
                  <SuccessCell
                    row={row}
                    showStats={showStats}
                    statsAccuracy={statsAccuracy}
                  />
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------

function CollapsedRow({ span }: { span: number }) {
  return (
    <td
      colSpan={span}
      className="border-b border-zinc-100 px-2 py-1 text-[10px] italic text-zinc-400 dark:border-zinc-900"
    >
      <span className="opacity-60">Hidden — toggle to show.</span>
    </td>
  );
}

// ---------------------------------------------------------------------------
// CellButton — aspect-square clickable cell. `showGlyph` controls
// whether the ✓ / ✗ / ! / · char renders (drop it when cells get
// smaller than ~14px). `hideOutside` renders "outside" cells as
// invisible (Total mode only).
// ---------------------------------------------------------------------------

/** Verdicts just set from the quick popover, keyed by instance id. */
const ResolvedContext = createContext<Record<string, "completed" | "missed">>({});

function CellButton({
  cell: rawCell,
  todayStr,
  activityName,
  tags,
  showGlyph,
  aspectClass,
  onOpen,
}: {
  cell: GridCell;
  todayStr: string;
  activityName: string;
  tags: string[];
  showGlyph: boolean;
  /** "aspect-square" | "aspect-[2/1]" | etc — the grid cell's shape. */
  aspectClass: string;
  onOpen: (i: DayInstance, rect?: DOMRect) => void;
}) {
  const justResolved = useContext(ResolvedContext);
  const { doneColor } = useContext(GridPrefsContext);
  const override = rawCell.instance ? justResolved[rawCell.instance.id] : undefined;
  const cell: GridCell = override ? { ...rawCell, state: override } : rawCell;
  // Outside-days (activity hadn't started yet / had already ended)
  // AND not-scheduled days (rhythm doesn't apply this day) both render
  // as empty grid slots. The grid is now a pure "things you were
  // actually on the hook for" surface — no visual noise for off-days.
  if (cell.state === "outside" || cell.state === "not-scheduled") {
    return <div className={aspectClass} />;
  }

  const isToday = cell.dateStr === todayStr;
  let bg = "";
  let glyph: React.ReactNode = "";
  let statusLine: string;

  switch (cell.state) {
    case "completed": {
      const color = doneColor(tags);
      bg = color
        ? `${tagDotClasses(color)} text-zinc-950 hover:opacity-80`
        : "bg-emerald-500 text-white hover:bg-emerald-600";
      glyph = "✓";
      statusLine = "Completed";
      break;
    }
    case "missed":
      bg = "bg-red-500 text-white hover:bg-red-600";
      glyph = "✗";
      statusLine = "Missed";
      break;
    case "overdue":
      bg =
        "bg-amber-300 text-amber-900 hover:bg-amber-400 dark:bg-amber-700 dark:text-amber-100";
      glyph = "!";
      statusLine = "Unlabeled";
      break;
    case "scheduled":
      bg =
        "border border-zinc-300 bg-zinc-50 text-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900";
      glyph = "·";
      statusLine = "Scheduled";
      break;
    // "outside" and "not-scheduled" are handled by the early-return
    // guard above CellButton's switch, so they're filtered out of
    // cell.state by the time we get here.
  }

  const baseCls = `group/cell relative ${aspectClass} rounded-[1px] ${bg}${
    showGlyph
      ? " flex items-center justify-center text-[10px] font-medium leading-none"
      : ""
  } transition-colors`;
  const ringCls = isToday ? " ring-1 ring-zinc-900 dark:ring-zinc-50" : "";

  const tooltip = (
    <Tooltip
      statusLine={statusLine}
      activityName={activityName}
      dateStr={cell.dateStr}
    />
  );

  if (!cell.instance) {
    return (
      <div className={baseCls + ringCls} aria-label={statusLine}>
        {showGlyph && glyph}
        {tooltip}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) =>
        cell.instance && onOpen(cell.instance, e.currentTarget.getBoundingClientRect())
      }
      className={baseCls + ringCls + " cursor-pointer"}
      aria-label={`${statusLine} — ${activityName} on ${cell.dateStr}`}
    >
      {showGlyph && glyph}
      {tooltip}
    </button>
  );
}

// ---------------------------------------------------------------------------

function Tooltip({
  statusLine,
  activityName,
  dateStr,
}: {
  statusLine: string;
  activityName: string;
  dateStr: string;
}) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-left text-[11px] font-normal leading-snug text-zinc-50 shadow-lg group-hover/cell:block dark:border-zinc-300 dark:bg-zinc-50 dark:text-zinc-900"
    >
      <span className="block font-semibold">{statusLine}</span>
      <span className="block">{activityName}</span>
      <span className="block text-zinc-300 dark:text-zinc-600">
        {formatDateDmy(dateStr)}
      </span>
    </span>
  );
}

// Activity-name cell. `linesMax` caps how many wrapped lines the name
// shows before truncating with "…", per mode:
//   - Week:  2 (the Activity column is narrow on mobile, so wrapping to
//             a 2nd line roughly doubles how much of the name is
//             readable; day cells stay aspect-square and just center
//             in the slightly-taller row, so box sizes don't change)
//   - Month: 3 (cells block is multi-row but cells are short
//             rectangles → ~100px tall; 3 name lines fit comfortably)
//   - Total: 2 (cells block can shrink down to ~20-30px for power
//             users with hundreds of weeks; 2 lines avoids the name
//             pushing the row taller than the heatmap itself)
function NameCell({
  row,
  isOff,
  onToggle,
  linesMax,
}: {
  row: GridRow;
  isOff: boolean;
  onToggle: (id: string) => void;
  linesMax: 1 | 2 | 3;
}) {
  const clampCls =
    linesMax === 1
      ? "line-clamp-1"
      : linesMax === 2
        ? "line-clamp-2"
        : "line-clamp-3";
  return (
    <th
      scope="row"
      className="border-b border-zinc-100 px-2 py-0.5 text-left align-top text-sm font-medium text-zinc-800 dark:border-zinc-900 dark:text-zinc-200"
    >
      {/* Phone: the toggle sits under the name so names get the full width. */}
      <div className="flex flex-col items-start gap-1 sm:flex-row sm:gap-1.5">
        <div className="w-full min-w-0 flex-1">
          {/* No `block` here — that overrides line-clamp's
              `display: -webkit-box` and prevents the clamp from
              taking effect, which is what was letting long unbroken
              names like "testtttttttt..." spill past the line limit.
              `overflow-wrap:anywhere` (not `break-words`) is required so long
              run-on words can break (normal words stay whole); otherwise
              they'd overflow horizontally and line-clamp wouldn't
              save us. */}
          <span
            className={`font-medium leading-tight [overflow-wrap:anywhere] ${clampCls}`}
            title={row.activity.name}
          >
            {row.activity.name}
          </span>
          {row.unlabeled > 0 && <UnlabeledBadge count={row.unlabeled} />}
          {row.goal && row.goal.target > 0 && <GoalBar progress={row.goal} compact />}
        </div>
        <SlideToggle isOff={isOff} onClick={() => onToggle(row.activity.id)} />
      </div>
    </th>
  );
}

function TypeCell({ row, tagMap }: { row: GridRow; tagMap: TagMap }) {
  // Rhythm category on top; if the activity has tags, a "Tags" link
  // appears underneath that opens a small popover with the chips. The
  // popover sits next to the link via group-hover so users don't need
  // an extra click. (Mobile users can long-press for the same effect
  // via the native :hover fallback.)
  return (
    <td className="overflow-hidden border-b border-zinc-100 px-1 py-0.5 align-top text-left text-xs text-zinc-500 dark:border-zinc-900 sm:px-2">
      <div className="break-words">{row.rhythmCategory}</div>
      {row.activity.tags.length > 0 && (
        <div className="group/tags relative inline-block">
          <span className="cursor-pointer text-[10px] text-blue-600 underline-offset-2 hover:underline dark:text-blue-400">
            Tags
          </span>
          {/* Popover */}
          <span
            role="tooltip"
            className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden min-w-max max-w-[14rem] rounded-md border border-zinc-200 bg-white p-2 shadow-md group-hover/tags:block dark:border-zinc-700 dark:bg-zinc-900"
          >
            <TagChipList
              names={row.activity.tags}
              tags={tagMap}
              size="xs"
            />
          </span>
        </div>
      )}
    </td>
  );
}

function SuccessCell({
  row,
  showStats,
  statsAccuracy,
}: {
  row: GridRow;
  showStats: boolean;
  statsAccuracy: boolean;
}) {
  // Optional "Total count" line (accuracy or just the number) + an optional
  // streak/accumulation line driven by the activity's streak mode
  // (Settings → Streaks).
  const streakLine = formatStreak(row.streakMode, row.streak, row.streakGoal);
  const showAny = showStats || streakLine !== null;
  return (
    <td className="border-b border-zinc-100 px-2 py-0.5 align-top text-center text-xs tabular-nums dark:border-zinc-900">
      {!showAny && <span className="text-zinc-300 dark:text-zinc-700">—</span>}
      {showStats &&
        (statsAccuracy ? (
          <div className={pctClass(row.pct)}>
            {row.pct === null ? (
              "—"
            ) : (
              <span>
                {row.done}/{row.onTheHook} | {row.pct}%
              </span>
            )}
          </div>
        ) : (
          <div className="text-zinc-700 dark:text-zinc-300">{row.done}</div>
        ))}
      {streakLine && (
        <div className="text-[11px] text-orange-500 dark:text-orange-400">
          {streakLine}
        </div>
      )}
    </td>
  );
}

// Render the streak/accumulation value for a mode, or null to show nothing.
// Shared with the calendar day list via lib/domain/streak.
const formatStreak = formatStreakDisplay;

function UnlabeledBadge({ count }: { count: number }) {
  return (
    <span
      title={`${count} past-due occurrences still need a verdict (mark complete or missed)`}
      className="mt-1 inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

// ---------------------------------------------------------------------------

function SlideToggle({
  isOff,
  onClick,
}: {
  isOff: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      role="switch"
      aria-checked={!isOff}
      title={isOff ? "Show this row" : "Hide this row"}
      className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
        isOff
          ? "bg-zinc-300 dark:bg-zinc-700"
          : "bg-emerald-500 dark:bg-emerald-600"
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
          isOff ? "translate-x-0.5" : "translate-x-3.5"
        }`}
      />
    </button>
  );
}

// ---------------------------------------------------------------------------

function SinglesBanner({
  done,
  total,
  rangeLabel,
  singles,
  onOpenInstance,
}: {
  done: number;
  total: number;
  rangeLabel: string;
  singles: DayInstance[];
  onOpenInstance: (i: DayInstance) => void;
}) {
  // Zero singles in the range → static "nothing here" banner, no
  // expand affordance.
  if (total === 0 && done === 0) {
    return (
      <p className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
        No one-time events {rangeLabel}.
      </p>
    );
  }

  // Expandable via native <details>. The summary keeps the original
  // "X/Y" sentence; opening it reveals one clickable banner per
  // single-event instance. Each banner opens the same ActivityModal a
  // normal Day-view row opens — so the user can mark complete /
  // missed / edit / add notes / etc. straight from the grid.
  return (
    <details className="rounded-md border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
      <summary className="cursor-pointer list-none px-3 py-2 text-center text-xs text-zinc-700 dark:text-zinc-300">
        You have also completed{" "}
        <strong className="tabular-nums">
          {done}/{total}
        </strong>{" "}
        one-time events {rangeLabel}.
        <span className="ml-2 text-[10px] text-zinc-400">
          (click to expand)
        </span>
      </summary>
      <ul className="flex flex-col gap-1 border-t border-zinc-200 px-2 py-2 dark:border-zinc-800">
        {singles.map((inst) => (
          <li key={inst.id}>
            <SinglesRow inst={inst} onOpen={onOpenInstance} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function SinglesRow({
  inst,
  onOpen,
}: {
  inst: DayInstance;
  onOpen: (i: DayInstance) => void;
}) {
  // One row per one-time instance. Status dot on the left mirrors the
  // grid's cell colors so the user can see at a glance which singles
  // are done / missed / unlabeled / still upcoming.
  const a = inst.activity;
  const isCompleted = inst.completionCount > 0;

  let dotCls: string;
  let label: string;
  if (isCompleted) {
    dotCls = "bg-emerald-500";
    label = "Completed";
  } else {
    // Pending. Whether it's "missed/unlabeled/scheduled" depends on
    // the scheduled date vs today — easier to just say "Pending" here
    // and let the modal show the full picture.
    dotCls = "bg-zinc-300 dark:bg-zinc-700";
    label = "Pending";
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(inst)}
      title="Click to open — mark complete / missed / edit"
      className="flex w-full min-w-0 items-start gap-2 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-left text-xs transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
    >
      <span
        aria-hidden
        title={label}
        className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${dotCls}`}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-zinc-800 dark:text-zinc-200">
          {a.name}
        </span>
        <span className="block truncate text-[11px] text-zinc-500">
          {summarizeRhythm(a.rhythm, a.scheduled_times)} ·{" "}
          {formatDateDmy(inst.scheduled_for)}
        </span>
        {a.notes && (
          <span className="block truncate text-[11px] text-zinc-500">
            {a.notes}
          </span>
        )}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------

function GridLegend() {
  const items: Array<{ label: string; swatch: string }> = [
    { label: "Done", swatch: "bg-emerald-500" },
    { label: "Missed", swatch: "bg-red-500" },
    { label: "Unlabeled", swatch: "bg-amber-300 dark:bg-amber-700" },
    {
      label: "Scheduled",
      swatch:
        "border border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900",
    },
  ];
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1">
          <span
            aria-hidden
            className={`inline-block h-3 w-3 rounded ${it.swatch}`}
          />
          {it.label}
        </span>
      ))}
    </p>
  );
}

// ---------------------------------------------------------------------------

function pctClass(pct: number | null): string {
  if (pct === null) return "text-zinc-400";
  if (pct >= 80) return "font-semibold text-emerald-700 dark:text-emerald-300";
  if (pct >= 50) return "text-amber-700 dark:text-amber-300";
  return "text-red-700 dark:text-red-300";
}

// Brief row tint when arriving from a friend-reminder link. The caller
// clears the highlight id after a moment; the duration-700 transition makes
// it fade back out (the "highlight for an instant" effect).
function rowHighlightClass(
  id: string,
  highlight: string | null | undefined
): string {
  return id === highlight
    ? "bg-amber-100 transition-colors duration-700 dark:bg-amber-950/40"
    : "transition-colors duration-700";
}

function mondayPad(date: Date): number {
  const day = date.getDay();
  return (day + 6) % 7;
}

function formatMonthYearShort(d: Date): string {
  return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

function formatDateDmy(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const month = date.toLocaleDateString(undefined, { month: "short" });
  const dd = String(d).padStart(2, "0");
  return `${dd} ${month} ${y}`;
}

// ---------------------------------------------------------------------------
// SortableTH — column header that wires a left-click → cycleSort and a
// right-click → context menu to the parent's sort state. Shows a small
// arrow indicator next to the label when this column is the active
// sort.
// ---------------------------------------------------------------------------

function SortableTH({
  column,
  controls,
  className = "",
  children,
}: {
  column: GridSortColumn;
  controls: {
    sort: SortState;
    cycleSort: (column: GridSortColumn) => void;
    onContextMenu: (column: GridSortColumn, e: React.MouseEvent) => void;
  };
  className?: string;
  children: React.ReactNode;
}) {
  const isActive = controls.sort?.column === column;
  // Tiny indicator suffix. Direction depends on the stage — we display
  // ↑ for stage 1 (first-direction) and ↓ for any later stage. The
  // exact semantics differ per column (alpha vs counts vs success
  // metric) but visually "↑/↓ = something is sorted" is enough.
  const indicator = !isActive
    ? null
    : controls.sort!.stage === 1
      ? "↑"
      : "↓";
  // IMPORTANT: do NOT wrap `children` in an `inline-flex` container.
  // The Week / Month thead day-labels are a `grid grid-cols-7` that
  // MUST fill the full TH width so each label aligns with the
  // corresponding day-cell column below. Wrapping it in inline-flex
  // collapses the grid to its content width and breaks alignment.
  // Indicator floats absolutely in the top-right corner so it
  // doesn't take part in the children's layout.
  return (
    <th
      scope="col"
      onClick={() => controls.cycleSort(column)}
      onContextMenu={(e) => controls.onContextMenu(column, e)}
      title="Click to sort · right-click for options"
      className={`sticky ${STICKY_THEAD_TOP} relative z-10 cursor-pointer select-none border-b border-zinc-200 bg-white px-2 py-2 text-left text-[10px] font-medium uppercase tracking-wide text-zinc-500 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900 ${className}`}
    >
      {children}
      {indicator && (
        <span
          aria-hidden
          className="pointer-events-none absolute right-1 top-1 text-zinc-700 dark:text-zinc-200"
        >
          {indicator}
        </span>
      )}
    </th>
  );
}

// ---------------------------------------------------------------------------
// SortContextMenu — small popover shown on right-click of a SortableTH.
// Lists every named stage for the column so the user can pick directly
// rather than cycle. "Default" clears the sort.
// ---------------------------------------------------------------------------

function SortContextMenu({
  state,
  typeStages,
  onPick,
  onClose,
}: {
  state: { column: GridSortColumn; x: number; y: number };
  typeStages: string[];
  onPick: (column: GridSortColumn, stage: number | null) => void;
  onClose: () => void;
}) {
  // Close on outside click — install a window listener while open.
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-sort-context-menu]")) onClose();
    };
    // Defer one tick so the same right-click that opened the menu
    // doesn't immediately close it.
    const t = setTimeout(() => {
      window.addEventListener("mousedown", handler);
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", handler);
    };
  }, [onClose]);

  // Build label list per column.
  let options: Array<{ stage: number | null; label: string }>;
  switch (state.column) {
    case "activity":
      options = [
        { stage: null, label: "Default order" },
        { stage: 1, label: "Activity A → Z" },
        { stage: 2, label: "Activity Z → A" },
      ];
      break;
    case "days":
      options = [
        { stage: null, label: "Default order" },
        { stage: 1, label: "Most scheduled (in period)" },
        { stage: 2, label: "Least scheduled (in period)" },
        { stage: 3, label: "Most completed" },
        { stage: 4, label: "Most missed" },
      ];
      break;
    case "type":
      options = [
        { stage: null, label: "Default order" },
        ...typeStages.map((t, i) => ({
          stage: i + 1,
          label: `${t} first`,
        })),
      ];
      break;
    case "success":
      options = [
        { stage: null, label: "Default order" },
        { stage: 1, label: "Success % (high → low)" },
        { stage: 2, label: "Success % (low → high)" },
        { stage: 3, label: "Streak (high → low)" },
        { stage: 4, label: "Streak (low → high)" },
      ];
      break;
  }

  return (
    <div
      data-sort-context-menu
      role="menu"
      style={{
        position: "fixed",
        // Clamp inside the viewport so the menu never falls off-screen
        // on edge clicks.
        left: Math.min(state.x, window.innerWidth - 220),
        top: Math.min(state.y, window.innerHeight - 280),
      }}
      className="z-50 min-w-[200px] rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
    >
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          onClick={() => onPick(state.column, o.stage)}
          className="block w-full px-3 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// TagFilterPopover — controlled popover for the grid view's tag filter.
// Lifts cleanly into GridSection (above GridTable) so it can sit
// visually inside the GridNavigator row alongside the date controls.
// Closes on outside-click via a window listener; clicking inside the
// panel stays open. Two action buttons: Select all (clears the
// hidden set) and Deselect all (hides all tags including __none__).
// ---------------------------------------------------------------------------

export function TagFilterPopover({
  tagNames,
  hiddenTags,
  tagMap,
  onToggle,
  onSelectAll,
  onDeselectAll,
}: {
  tagNames: string[];
  hiddenTags: ReadonlySet<string>;
  tagMap: TagMap;
  onToggle: (name: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Outside-click + Escape closer. Subscribes only while open so we
  // aren't running a global listener for nothing the rest of the time.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hiddenCount = hiddenTags.size;
  const allOn = hiddenCount === 0;
  const allOff = hiddenCount === tagNames.length + 1;
  const noTagsHidden = hiddenTags.has("__none__");
  const visibleCount = tagNames.length + 1 - hiddenCount;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`shrink-0 cursor-pointer rounded-md border px-2 py-1 text-xs font-medium ${
          allOn
            ? "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
        }`}
      >
        Tags: {allOn ? "All" : `${visibleCount} of ${tagNames.length + 1}`}
      </button>

      {open && (
        <div
          role="dialog"
          className="absolute right-0 top-full z-40 mt-1 max-h-72 w-56 overflow-y-auto rounded-md border border-zinc-200 bg-white p-2 shadow-md dark:border-zinc-700 dark:bg-zinc-900"
        >
          {/* One toggle button that flips between "Select all" and
              "Deselect all" depending on current state. When everything
              is already visible, the helpful action is to hide everything
              so the user can re-check just the few they want. */}
          <button
            type="button"
            onClick={allOff ? onSelectAll : onDeselectAll}
            className="mb-1 w-full rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
          >
            {allOff ? "↺ Select all" : "✕ Deselect all"}
          </button>
          <ul className="flex flex-col gap-0.5">
            {tagNames.map((name) => {
              const hidden = hiddenTags.has(name);
              const color = tagMap[name]?.color ?? "gray";
              return (
                <li key={name}>
                  <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800">
                    <input
                      type="checkbox"
                      checked={!hidden}
                      onChange={() => onToggle(name)}
                    />
                    <span
                      aria-hidden
                      className={`inline-block h-2 w-2 rounded-full ${tagDotClasses(
                        color
                      )}`}
                    />
                    <span className="flex-1 truncate">{name}</span>
                  </label>
                </li>
              );
            })}
            <li>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-xs italic text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <input
                  type="checkbox"
                  checked={!noTagsHidden}
                  onChange={() => onToggle("__none__")}
                />
                <span className="flex-1">(no tags)</span>
              </label>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
