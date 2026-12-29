"use client";

// ---------------------------------------------------------------------------
// AdventuresView — the Adventures tab: a catalog of specific outings you can
// browse as a List or on a Map (tap a dot for the basics, again to open it),
// with search + filters (type, my / min / max level, prerequisites, done, max
// length, max distance from a chosen point) and sorting (name, nearest, top rated, newest).
//
// Location is always a one-off stamp the user shares (one device reading, or
// a point picked on the map) — never watched in the background — and is only
// remembered on this device if they say so (same pref as Invitations).
// Distances are computed client-side; the point never leaves the browser.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

import { reviewAdventureSubmission, type AdventureCatalog } from "@/app/actions/adventures";
import { LevelSlider } from "@/app/_components/level-slider";
import { MultiPinMapLazy } from "@/app/_components/multi-pin-map-lazy";
import {
  NearPointPicker,
  RememberLocationPrompt,
  getBrowserCoords,
} from "@/app/_components/near-point";
import {
  ADVENTURE_CATEGORIES,
  CATEGORY_LABEL,
  SKILL_LABEL,
  adventureBasics,
  areaOf,
  isState,
  daysAgoLabel,
  formatDistance,
  formatDuration,
  groupByPlace,
  haversineKm,
  hazardLabel,
  recentHazards,
  unmetPrereqs,
  type Adventure,
  type HazardReport,
  type AdventureCategory,
} from "@/lib/domain/adventures";
import type { Invitation, InvitationCommunity } from "@/lib/domain/invitations";
import { gearFor, gearName, missingGear, type Certificate } from "@/lib/domain/kit";
import { SKILL_NAME, effortKm, hasLevel, levelInPlainWords, outlook, outlookChip, ownScale, type Fitness } from "@/lib/domain/levels";
import { atMyStep, rangeText, stepSkillsOf } from "@/lib/domain/steps";
import { roadTo, type RoadCandidate } from "@/lib/domain/road";
import { type TerrainBundle } from "@/app/actions/terrain";
import { MyRoads } from "./road";
import { hasTerrain, TerrainLine } from "./terrain-section";
import type { TagMap } from "@/lib/domain/tags";
import { useDistanceUnit, writeDistanceUnit } from "@/lib/ui/distance-unit-client";
import {
  clearSavedLocation,
  getRememberLocationPref,
  getSavedLocation,
  saveLocation,
  setRememberLocationPref,
  type SavedLocation,
} from "@/lib/ui/saved-location-client";

import { AdventureDetail } from "./adventure-detail";
import { FeedbackQueue, InvitationsLine } from "./adventure-extras";
import { AdventureFormModal } from "./adventure-form";
import { NeedsLine, lackingCertificates } from "./needs";
import { VerdictChip } from "./outlook";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";
const smallBtn =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const selectCls =
  "rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900";

const PAGE = 20;
const AREA_KEY = "mission-adventure-area";

type Sort = "name" | "nearest" | "rating" | "newest";
type DoneFilter = "all" | "todo" | "done";

function roadCandidate(a: Adventure, t: TerrainBundle): RoadCandidate {
  const onFoot = (a.category === "hike" || a.category === "run") && a.distanceKm;
  const days = Math.max(1, Math.ceil((a.estDurationMinutes ?? 0) / 1440));
  return {
    id: a.id,
    lat: a.lat,
    lng: a.lng,
    effort: onFoot
      ? effortKm({ distanceM: a.distanceKm! * 1000, climbM: a.elevationGainM, packKg: null }) / days
      : null,
    terrain: t.byAdventure[a.id]?.terrain ?? null,
    done: !!a.doneOn,
    prerequisites: a.prerequisites.map((p) => p.id),
  };
}

export function AdventuresView({
  bell,
  catalog,
  fitness,
  biggestDay,
  terrain,
  communities,
  invitations,
  initialOpenId,
  initialCategory,
  initialFit,
  initialMyGear,
  gear,
  certificates,
  tagMap,
  todayStr,
}: {
  bell: React.ReactNode;
  /** The viewer's communities (canHost = may add to its calendar). */
  communities: InvitationCommunity[];
  /** Open invitations the viewer can see, soonest first (any subject). */
  invitations: Invitation[];
  /** ?open=<id>: open this adventure on arrival (links from invitations). */
  initialOpenId: string | null;
  /** ?type=surf: only that type on arrival. */
  initialCategory: AdventureCategory | "";
  /** ?fit=mine and ?gear=mine: those filters on. */
  initialFit: boolean;
  initialMyGear: boolean;
  /** What the viewer has. */
  gear: string[];
  certificates: Certificate[];
  catalog: AdventureCatalog;
  /** What the viewer can do on foot and by bike, from their own logged results. */
  fitness: Fitness;
  /** Their biggest day on foot this past year (effort km). */
  biggestDay: number | null;
  terrain: TerrainBundle;
  tagMap: TagMap;
  todayStr: string;
}) {
  const router = useRouter();
  const { adventures, isAdmin, userId } = catalog;
  const distUnit = useDistanceUnit();

  const [view, setView] = useState<"list" | "map">("list");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<AdventureCategory | "">(initialCategory);
  // Rides and climbs have their own scales, so the level filters switch to them with the type.
  const levelSkill = category === "bike" ? "cycling" : category === "climb" ? "climbing" : "hiking";
  const myLevel = fitness[category === "bike" || category === "climb" ? category : "hike"].level;
  // Ski areas, surf spots and rivers have steps instead of a level.
  const stepSkills = hasLevel(category) ? [] : stepSkillsOf(category);
  const myStep = stepSkills.filter((s) => fitness.steps[s.key]).sort((x, y) => fitness.steps[y.key]! - fitness.steps[x.key]!)[0];
  const [minLevel, setMinLevel] = useState<number | null>(null);
  const [maxLevel, setMaxLevel] = useState<number | null>(null);
  // The map dot tapped, as the id of the first outing there.
  const [dot, setDot] = useState<string | null>(null);
  const [doneFilter, setDoneFilter] = useState<DoneFilter>("all");
  const [readyOnly, setReadyOnly] = useState(false);
  const [fitOnly, setFitOnly] = useState(initialFit);
  const [myGearOnly, setMyGearOnly] = useState(initialMyGear);
  const [maxHours, setMaxHours] = useState<number | null>(null);
  const [maxAwayKm, setMaxAwayKm] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>("name");
  // Which state to show ("" = all), remembered in this browser.
  const [area, setArea] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [showFilters, setShowFilters] = useState(false);

  // The type whose waiting drafts are about to be published together.
  const [confirmType, setConfirmType] = useState<AdventureCategory | null>(null);
  const [approving, startApprove] = useTransition();
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const [editing, setEditing] = useState<Adventure | "new" | null>(null);
  const [suggesting, setSuggesting] = useState<Adventure | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  // Location stamp (never watched).
  const [here, setHere] = useState<SavedLocation | null>(null);
  const [picking, setPicking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [askRemember, setAskRemember] = useState<SavedLocation | null>(null);

  function applyPoint(p: SavedLocation, restored = false) {
    setHere(p);
    setPicking(false);
    setLocError(null);
    if (!restored) {
      const pref = getRememberLocationPref();
      if (pref === "yes") saveLocation(p);
      else if (pref === null) setAskRemember(p);
    }
    setSort((s) => (s === "name" ? "nearest" : s));
  }
  async function locateOnce() {
    setLocError(null);
    setLocating(true);
    try {
      const c = await getBrowserCoords();
      applyPoint({ ...c, label: null, source: "device" });
    } catch (e) {
      setLocError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }
  function clearPoint() {
    setHere(null);
    setMaxAwayKm(null);
    setSort((s) => (s === "nearest" ? "name" : s));
    clearSavedLocation();
  }
  useEffect(() => {
    const saved = getSavedLocation();
    if (!saved) return;
    const t = setTimeout(() => applyPoint(saved, true), 0);
    return () => clearTimeout(t);
  }, []);

  const areas = useMemo(
    () => [...new Set(adventures.filter((a) => a.status === "approved").map(areaOf))].sort(),
    [adventures]
  );
  function pickArea(next: string) {
    setArea(next);
    setLimit(PAGE);
    try {
      localStorage.setItem(AREA_KEY, next);
    } catch {}
  }
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setArea(localStorage.getItem(AREA_KEY) ?? "");
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);
  // A remembered state with nothing in it any more shows everything.
  const inArea = areas.includes(area) ? area : "";

  const doneIds = useMemo(
    () => new Set(adventures.filter((a) => a.doneOn).map((a) => a.id)),
    [adventures]
  );
  const awayKm = (a: Adventure) => (here ? haversineKm(here, a) : null);

  const mineInReview = adventures.filter(
    (a) => a.createdBy === userId && a.status !== "approved"
  );
  const toReview = isAdmin
    ? adventures.filter((a) => a.status === "pending" && a.createdBy !== userId)
    : [];

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = adventures.filter((a) => {
      if (a.status !== "approved") return false;
      if (inArea && areaOf(a) !== inArea) return false;
      if (category && a.category !== category) return false;
      if (minLevel !== null || maxLevel !== null) {
        const size = outlook(a, fitness);
        if (!size?.needs || size.skill !== levelSkill) return false;
        if (size.needs < (minLevel ?? 1) || size.needs > (maxLevel ?? 99)) return false;
      }
      if (doneFilter === "done" && !a.doneOn) return false;
      if (doneFilter === "todo" && a.doneOn) return false;
      if (readyOnly && unmetPrereqs(a, doneIds).length + lackingCertificates(a, certificates, todayStr).length > 0)
        return false;
      if (myGearOnly && missingGear(gearFor(a), gear).length > 0) return false;
      if (fitOnly && !(a.doneOn && hasLevel(a.category))) {
        const size = outlook(a, fitness);
        if (size?.verdict !== "ready" || (size.kind === "steps" && !atMyStep(size.steps!))) return false;
      }
      if (maxHours !== null && (a.estDurationMinutes === null || a.estDurationMinutes > maxHours * 60))
        return false;
      if (maxAwayKm !== null && here && haversineKm(here, a) > maxAwayKm) return false;
      if (needle) {
        const hay = `${a.name} ${a.locationLabel} ${a.description ?? ""} ${[...a.equipment, ...gearFor(a).map(gearName)].join(" ")}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    return list.sort((x, y) => {
      if (sort === "nearest" && here) return haversineKm(here, x) - haversineKm(here, y);
      if (sort === "rating") return (y.avgRating ?? -1) - (x.avgRating ?? -1) || y.reviewCount - x.reviewCount;
      if (sort === "newest") return y.createdAt.localeCompare(x.createdAt);
      return x.name.localeCompare(y.name);
    });
  }, [adventures, q, category, levelSkill, minLevel, maxLevel, doneFilter, readyOnly, fitOnly, myGearOnly, gear, certificates, todayStr, fitness, maxHours, maxAwayKm, here, sort, doneIds, inArea]);

  const candidates = useMemo(
    () => adventures.filter((a) => a.status === "approved").map((a) => roadCandidate(a, terrain)),
    [adventures, terrain]
  );
  const disputed = isAdmin
    ? adventures.filter((a) => (terrain.byAdventure[a.id]?.disputed.length ?? 0) > 0)
    : [];
  const waitingTypes = ADVENTURE_CATEGORIES.map((c) => ({ c, n: toReview.filter((a) => a.category === c).length })).filter(
    (t) => t.n > 0
  );
  function approveType(c: AdventureCategory) {
    startApprove(async () => {
      const ids = toReview.filter((a) => a.category === c).map((a) => a.id);
      let failed = 0;
      for (let i = 0; i < ids.length; i += 5) {
        const rs = await Promise.all(ids.slice(i, i + 5).map((id) => reviewAdventureSubmission(id, "approved")));
        failed += rs.filter((r) => "error" in r).length;
      }
      setFlash(failed ? `${failed} couldn't be approved.` : `Approved ${ids.length}.`);
      setConfirmType(null);
      router.refresh();
    });
  }

  const invitesBy = useMemo(() => {
    const m = new Map<string, Invitation[]>();
    for (const i of invitations)
      if (i.adventureId) m.set(i.adventureId, [...(m.get(i.adventureId) ?? []), i]);
    return m;
  }, [invitations]);
  const places = useMemo(() => groupByPlace(shown), [shown]);
  const place = places.find((g) => g[0].id === dot) ?? null;
  function tapDot(id: string | null) {
    const g = places.find((x) => x[0].id === id);
    // A second tap on the same dot opens it, when there's only one thing there.
    if (g && id === dot && g.length === 1) setOpenId(g[0].id);
    else setDot(id);
  }

  const open = openId ? adventures.find((a) => a.id === openId) ?? null : null;
  const activeFilters =
    (category ? 1 : 0) +
    (minLevel !== null ? 1 : 0) +
    (maxLevel !== null ? 1 : 0) +
    (doneFilter !== "all" ? 1 : 0) +
    (readyOnly ? 1 : 0) +
    (fitOnly ? 1 : 0) +
    (myGearOnly ? 1 : 0) +
    (maxHours !== null ? 1 : 0) +
    (maxAwayKm !== null ? 1 : 0);
  const awayOptions = distUnit === "mi" ? [5, 10, 25, 50, 100, 250] : [10, 25, 50, 100, 250, 500];
  const MI = 1.609344;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Adventures</h1>
        <div className="flex shrink-0 items-center gap-2">
          {bell}
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            + Submit
          </button>
        </div>
      </header>

      {flash && (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          {flash}
        </p>
      )}

      {toReview.length > 0 && (
        <section className="rounded-md border border-amber-300 p-3 dark:border-amber-800">
          <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
            Waiting for your approval ({toReview.length})
          </h2>
          <ul className="mt-2 flex max-h-72 flex-col gap-1 overflow-y-auto">
            {toReview.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setOpenId(a.id)} className="text-sm underline-offset-2 hover:underline">
                  {a.name} <span className="text-zinc-500">· {CATEGORY_LABEL[a.category]}</span>
                </button>
              </li>
            ))}
          </ul>
          {toReview.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {waitingTypes
                .filter((t) => !confirmType || t.c === confirmType)
                .map(({ c, n }) => (
                  <button
                    key={c}
                    type="button"
                    disabled={approving}
                    onClick={() => (confirmType ? approveType(c) : setConfirmType(c))}
                    className={smallBtn}
                  >
                    {approving ? "Approving…" : `${confirmType ? "Yes, publish" : "Approve"} ${n} ${CATEGORY_LABEL[c]}`}
                  </button>
                ))}
              {confirmType && !approving && (
                <button type="button" onClick={() => setConfirmType(null)} className={smallBtn}>
                  Cancel
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {disputed.length > 0 && (
        <section className="rounded-md border border-amber-300 p-3 dark:border-amber-800">
          <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
            People disagree about the terrain ({disputed.length})
          </h2>
          <ul className="mt-2 flex flex-col gap-1">
            {disputed.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setOpenId(a.id)} className="text-sm underline-offset-2 hover:underline">
                  {a.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <MyRoads roads={terrain.roads} adventures={adventures} onOpen={setOpenId} />

      <FeedbackQueue feedback={catalog.feedback} adventures={adventures} onOpen={setOpenId} />

      {mineInReview.length > 0 && (
        <section className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Your submissions</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {mineInReview.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                <button type="button" onClick={() => setOpenId(a.id)} className="min-w-0 truncate text-left underline-offset-2 hover:underline">
                  {a.name}
                </button>
                <span className={`shrink-0 text-xs ${a.status === "pending" ? "text-amber-700 dark:text-amber-300" : "text-red-700 dark:text-red-400"}`}>
                  {a.status === "pending" ? "Awaiting approval" : "Not approved"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search adventures, places, gear…"
            className={inputCls}
            aria-label="Search adventures"
          />
          {here ? (
            <button type="button" onClick={() => setPicking((p) => !p)} className={`${smallBtn} max-w-32 shrink-0 truncate`}>
              📍 {here.label ? here.label.split(",")[0] : here.source === "device" ? "Near you" : "Chosen spot"}
            </button>
          ) : (
            <button type="button" onClick={() => void locateOnce()} disabled={locating} className={`${smallBtn} shrink-0`}>
              {locating ? "Locating…" : "📍 Near me"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-md border border-zinc-300 text-xs dark:border-zinc-700">
            {(["list", "map"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                aria-pressed={view === v}
                className={`px-3 py-1 font-medium ${view === v ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900" : "hover:bg-zinc-100 dark:hover:bg-zinc-900"}`}
              >
                {v === "list" ? "List" : "Map"}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setShowFilters((s) => !s)} className={smallBtn} aria-expanded={showFilters}>
            Filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
          </button>
          {areas.length > 1 && (
            <select value={inArea} onChange={(e) => pickArea(e.target.value)} className={selectCls} aria-label="Place">
              <option value="">Everywhere</option>
              {[
                { name: "United States", list: areas.filter(isState) },
                { name: "Other places", list: areas.filter((s) => !isState(s)) },
              ].map(
                (g) =>
                  g.list.length > 0 && (
                    <optgroup key={g.name} label={g.name}>
                      {g.list.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </optgroup>
                  )
              )}
            </select>
          )}
        </div>
        {locError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {locError}
          </p>
        )}
        {picking && (
          <NearPointPicker
            initial={here ? { lat: here.lat, lng: here.lng } : null}
            initialLabel={here?.label ?? null}
            radiusKm={maxAwayKm}
            applyLabel="Use this spot"
            onApply={(c, label, source) => applyPoint({ ...c, label, source })}
            onCancel={() => setPicking(false)}
          />
        )}

        {showFilters && (
          <div className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 px-3 text-xs dark:divide-zinc-800 dark:border-zinc-800">
            <div className="flex flex-wrap gap-1.5 py-3">
              {ADVENTURE_CATEGORIES.map((c) => (
                <FilterChip
                  key={c}
                  on={category === c}
                  onClick={() => {
                    setCategory(category === c ? "" : c);
                    // These have steps, so a level range left on would hide them all.
                    if (!hasLevel(c) && stepSkillsOf(c).length) {
                      setMinLevel(null);
                      setMaxLevel(null);
                    }
                  }}
                >
                  {CATEGORY_LABEL[c]}
                </FilterChip>
              ))}
            </div>
            <div className="flex flex-col gap-3 py-3">
              <div className="flex flex-wrap gap-1.5">
                <FilterChip
                  on={fitOnly}
                  onClick={() => {
                    setFitOnly(!fitOnly);
                    if (!fitOnly) setMaxLevel(null);
                  }}
                >
                  My level
                </FilterChip>
                {stepSkills.length === 0 && (
                  <>
                    <FilterChip
                      on={minLevel !== null}
                      onClick={() => setMinLevel(minLevel === null ? Math.min(myLevel ?? 20, maxLevel ?? 99) : null)}
                    >
                      Min level
                    </FilterChip>
                    <FilterChip
                      on={maxLevel !== null}
                      onClick={() => {
                        setMaxLevel(maxLevel === null ? Math.max(myLevel ?? 40, minLevel ?? 1) : null);
                        if (maxLevel === null) setFitOnly(false);
                      }}
                    >
                      Max level
                    </FilterChip>
                  </>
                )}
                <FilterChip on={myGearOnly} onClick={() => setMyGearOnly((g) => !g)}>
                  My gear
                </FilterChip>
                <FilterChip on={readyOnly} onClick={() => setReadyOnly((r) => !r)}>
                  Prerequisites done
                </FilterChip>
              </div>
              {fitOnly && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {stepSkills.length > 0 ? (
                    myStep ? (
                      <>
                        {category === "paddle" ? "Rivers up to" : "Places that have"} {rangeText(myStep, fitness.steps[myStep.key]!)}, your level in{" "}
                        {myStep.name.toLowerCase()}.
                      </>
                    ) : (
                      <>
                        You haven&rsquo;t picked your level yet.{" "}
                        <Link
                          href={stepSkills.length > 1 ? "/levels/skills" : `/levels/${stepSkills[0].key}`}
                          className="underline underline-offset-2"
                        >
                          Pick it
                        </Link>
                      </>
                    )
                  ) : myLevel === null ? (
                    <>
                      You don&rsquo;t have a {SKILL_NAME[levelSkill]} level yet.{" "}
                      <Link href={`/levels/${levelSkill}`} className="underline underline-offset-2">
                        Find your level
                      </Link>
                    </>
                  ) : (
                    <>
                      Everything you&rsquo;re ready for. You&rsquo;re {SKILL_NAME[levelSkill]} {myLevel}:{" "}
                      {levelInPlainWords(levelSkill, Math.max(1, myLevel), distUnit).replace(/^A/, "a")}
                    </>
                  )}
                </p>
              )}
              {minLevel !== null && (
                <LevelSlider
                  label="At least"
                  skill={levelSkill}
                  value={minLevel}
                  onChange={(v) => {
                    setMinLevel(v);
                    setMaxLevel((m) => (m !== null && m < v ? v : m));
                  }}
                  unit={distUnit}
                />
              )}
              {maxLevel !== null && (
                <LevelSlider
                  label="At most"
                  skill={levelSkill}
                  value={maxLevel}
                  onChange={(v) => {
                    setMaxLevel(v);
                    setMinLevel((m) => (m !== null && m > v ? v : m));
                  }}
                  unit={distUnit}
                />
              )}
              {fitOnly && !category && <p className="text-zinc-500">Only places that can be compared with your levels are shown.</p>}
              {myGearOnly && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {gear.length ? "Only what your gear covers, or that needs none." : "You haven't said what you own yet, so only outings that need nothing special are shown."}{" "}
                  <Link href="/adventures/gear" className="underline underline-offset-2">
                    {gear.length ? "Change my gear" : "Add my gear"}
                  </Link>
                </p>
              )}
              {!fitOnly && (minLevel !== null || maxLevel !== null) && (
                <p className="text-zinc-500">
                  {levelSkill === "cycling"
                    ? "Rides only."
                    : levelSkill === "climbing"
                      ? "Climbs with a grade only."
                      : "Hikes, runs and skis only. For rides or climbs, choose that type first."}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 py-3">
              {(["todo", "done"] as const).map((d) => (
                <FilterChip key={d} on={doneFilter === d} onClick={() => setDoneFilter(doneFilter === d ? "all" : d)}>
                  {d === "todo" ? "Not done yet" : "✓ Done"}
                </FilterChip>
              ))}
              <select
                value={maxHours ?? ""}
                onChange={(e) => setMaxHours(e.target.value === "" ? null : Number(e.target.value))}
                className={selectCls}
                aria-label="Maximum length"
              >
                <option value="">Any length</option>
                <option value="1">Up to 1 h</option>
                <option value="3">Up to 3 h</option>
                <option value="8">Up to a day (8 h)</option>
                <option value="24">Up to 24 h</option>
                <option value="72">Up to 3 days</option>
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={selectCls} aria-label="Sort">
                <option value="name">Sort A–Z</option>
                <option value="nearest" disabled={!here}>Nearest first</option>
                <option value="rating">Top rated first</option>
                <option value="newest">Newest first</option>
              </select>
              <select
                value={maxAwayKm ?? ""}
                onChange={(e) => setMaxAwayKm(e.target.value === "" ? null : Number(e.target.value))}
                disabled={!here}
                className={selectCls}
                aria-label="Maximum distance away"
                title={here ? undefined : "Choose a location first"}
              >
                <option value="">Any distance away</option>
                {awayOptions.map((n) => (
                  <option key={n} value={distUnit === "mi" ? n * MI : n}>
                    Within {n} {distUnit}
                  </option>
                ))}
              </select>
              {here ? (
                <button type="button" onClick={clearPoint} className={smallBtn}>
                  Clear location
                </button>
              ) : (
                <button type="button" onClick={() => setPicking((p) => !p)} className={smallBtn}>
                  Choose on map
                </button>
              )}
              <button
                type="button"
                onClick={() => writeDistanceUnit(distUnit === "km" ? "mi" : "km")}
                className={smallBtn}
                title="Switch distance units"
              >
                {distUnit === "km" ? "Show miles" : "Show km"}
              </button>
              {activeFilters > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory("");
                    setMinLevel(null);
                    setMaxLevel(null);
                    setDoneFilter("all");
                    setReadyOnly(false);
                    setFitOnly(false);
                    setMyGearOnly(false);
                    setMaxHours(null);
                    setMaxAwayKm(null);
                  }}
                  className="text-zinc-500 underline-offset-2 hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {view === "map" ? (
        <div className="relative">
          <MultiPinMapLazy
            pins={places.map((g) => ({
              id: g[0].id,
              lat: g[0].lat,
              lng: g[0].lng,
              label: g.map((a) => a.name).join(", "),
              count: g.length,
              done: g.every((a) => !!a.doneOn),
            }))}
            selectedId={dot}
            you={here ? { lat: here.lat, lng: here.lng } : null}
            onSelect={tapDot}
          />
          {place && (
            <ul className="absolute inset-x-2 bottom-7 z-10 max-h-56 divide-y divide-zinc-200 overflow-y-auto rounded-md border border-zinc-200 bg-white shadow-lg dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
              {place.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(a.id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">
                        {a.doneOn && <span className="mr-1 text-emerald-600" aria-label="Done">✓</span>}
                        {a.name}
                      </span>
                      <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                        {adventureBasics(a, distUnit) || CATEGORY_LABEL[a.category]}
                      </span>
                      <InvitationsLine invitations={invitesBy.get(a.id) ?? []} todayStr={todayStr} />
                    </span>
                    <span aria-hidden className="text-zinc-400">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {adventures.some((a) => a.status === "approved")
            ? "No adventures match. Try fewer filters."
            : "No adventures yet — submit the first one."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.slice(0, limit).map((a) => {
            const away = awayKm(a);
            const locked = unmetPrereqs(a, doneIds);
            const size = outlook(a, fitness);
            const verdict = a.doneOn ? null : (size?.verdict ?? null);
            const chip = size ? outlookChip(size) : null;
            const meta = [
              formatDuration(a.estDurationMinutes),
              adventureBasics({ ...a, estDurationMinutes: null }, distUnit),
              a.minPeople > 1 ? `${a.minPeople}+ people` : null,
            ].filter(Boolean);
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(a.id)}
                  className="flex w-full flex-col gap-1 rounded-md border border-zinc-200 bg-white px-4 py-3 text-left hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 font-medium">
                      {a.doneOn && <span className="mr-1 text-emerald-600" aria-label="Done">✓</span>}
                      {a.name}
                    </span>
                    {a.avgRating !== null && (
                      <span className="shrink-0 text-xs text-amber-600 dark:text-amber-400">
                        ★ {a.avgRating} <span className="text-zinc-500">({a.reviewCount})</span>
                      </span>
                    )}
                  </div>
                  <span className="truncate text-xs text-zinc-600 dark:text-zinc-400">
                    📍 {a.locationLabel}
                    {away !== null ? ` · ${formatDistance(away, distUnit)} away` : ""}
                  </span>
                  <span className="flex flex-wrap items-center gap-1 text-xs">
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{CATEGORY_LABEL[a.category]}</span>
                    {(chip || !ownScale(a.category)) && (
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">
                        {chip ?? SKILL_LABEL[a.skillLevel]}
                      </span>
                    )}
                    {verdict && <VerdictChip verdict={verdict} />}
                    {meta.length > 0 && <span className="text-zinc-600 dark:text-zinc-400">{meta.join(" · ")}</span>}
                  </span>
                  <InvitationsLine invitations={invitesBy.get(a.id) ?? []} todayStr={todayStr} />
                  {hasTerrain(a.category) && <TerrainLine state={terrain.byAdventure[a.id]} done={terrain.done} />}
                  <HazardLine reports={a.hazardReports} todayStr={todayStr} />
                  <NeedsLine adventure={a} gear={gear} certificates={certificates} todayStr={todayStr} />
                  {locked.length > 0 && (
                    <span className="text-xs text-amber-700 dark:text-amber-300">
                      Do first: {locked.map((p) => p.name).join(", ")}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {view === "list" && shown.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE)} className={`${smallBtn} min-h-11 self-center`}>
          {shown.length - limit > PAGE ? `Show ${PAGE} more (${shown.length - limit} left)` : `Show ${shown.length - limit} more`}
        </button>
      )}

      {open && (
        <AdventureDetail
          key={open.id}
          adventure={open}
          fitness={fitness}
          gear={gear}
          certificates={certificates}
          terrain={terrain}
          road={roadTo(roadCandidate(open, terrain), candidates, { effort: biggestDay, terrain: terrain.done })}
          adventures={adventures}
          doneIds={doneIds}
          userId={userId}
          isAdmin={isAdmin}
          distUnit={distUnit}
          todayStr={todayStr}
          tagMap={tagMap}
          communities={communities}
          invitations={invitesBy.get(open.id) ?? []}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            setEditing(open);
            setOpenId(null);
          }}
          onSuggestEdit={() => {
            setSuggesting(open);
            setOpenId(null);
          }}
          onOpenOther={setOpenId}
        />
      )}
      {editing && (
        <AdventureFormModal
          existing={editing === "new" ? null : editing}
          catalog={adventures}
          distUnit={distUnit}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setFlash(msg);
            router.refresh();
          }}
        />
      )}
      {suggesting && (
        <AdventureFormModal
          existing={suggesting}
          suggesting
          catalog={adventures}
          distUnit={distUnit}
          onClose={() => setSuggesting(null)}
          onSaved={(msg) => {
            setSuggesting(null);
            setFlash(msg);
          }}
        />
      )}
      {askRemember && (
        <RememberLocationPrompt
          purpose="adventures"
          point={askRemember}
          onAnswer={(remember) => {
            setRememberLocationPref(remember ? "yes" : "no");
            if (remember) saveLocation(askRemember);
            setAskRemember(null);
          }}
        />
      )}
    </div>
  );
}

function FilterChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-2.5 py-1 font-medium ${
        on
          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
          : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
      }`}
    >
      {children}
    </button>
  );
}

/** Recent hazards on a card, or that people went and saw none. */
function HazardLine({ reports, todayStr }: { reports: HazardReport[]; todayStr: string }) {
  const recent = recentHazards(reports, todayStr);
  if (!recent) return null;
  if (recent.list.length === 0)
    return (
      <span className="text-xs text-zinc-600 dark:text-zinc-400">
        ✓ No hazards seen {daysAgoLabel(recent.on, todayStr)}
      </span>
    );
  return (
    <span className="flex flex-wrap gap-1 text-xs">
      {recent.list.map((h) => (
        <span
          key={h.hazard}
          className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          {hazardLabel(h.hazard)} {daysAgoLabel(h.on, todayStr)}
        </span>
      ))}
    </span>
  );
}
