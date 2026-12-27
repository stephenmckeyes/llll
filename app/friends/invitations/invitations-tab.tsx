"use client";

// ---------------------------------------------------------------------------
// InvitationsTab — browse / filter / post invitations (migration 0084).
//
// - List of every invitation the viewer can see (RLS + get_available_
//   invitations), filtered client-side (search, source, community, skill,
//   tag, date range, distance) and sorted (soonest / nearest / newest).
// - "Use my location" takes ONE stamp of the device position (or "Choose on
//   map" lets the viewer search/tap a spot) and re-queries so distance shows
//   + Nearby-only invitations within range appear. The device is never
//   watched or re-read automatically. With the viewer's consent (asked on
//   their first stamp; Settings → Location), the stamp is remembered on this
//   device and re-used on later visits until they change it — see
//   lib/ui/saved-location-client. Never stored server-side.
// - "+ New invitation" opens the shared ActivityFormFields plus the
//   invitation-only fields (host, audience, location, radius, minimum level,
//   spots). Your own goes straight onto your calendar.
// - A card is short; tapping it opens the details (invitation-card.tsx).
// - "Add to my calendar" copies it onto the viewer's calendar with their
//   reminders (RSVP); "Leave" undoes that.
// ---------------------------------------------------------------------------

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";

import { getSocialOverview } from "@/app/actions/friends";
import { getMyLevels } from "@/app/actions/levels";
import {
  addInvitationToCalendarFormAction,
  createInvitationFormAction,
  getAvailableInvitations,
  updateInvitationFormAction,
} from "@/app/actions/invitations";
import {
  ActivityFormFields,
  type ActivityFormInitial,
} from "@/app/_components/activity-form-fields";
import { geocodeAddress, type GeocodeResult } from "@/app/actions/geocode";
import { LevelSlider } from "@/app/_components/level-slider";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import {
  NearPointPicker,
  RememberLocationPrompt,
  getBrowserCoords,
} from "@/app/_components/near-point";
import { RemindersField } from "@/app/_components/reminders-field";
import { Segmented } from "@/app/_components/segmented";
import {
  AUDIENCE_LABEL,
  DEFAULT_INVITATION_FILTERS,
  filterInvitations,
  LOCATION_KIND,
  LOCATION_KINDS,
  type Invitation,
  type InvitationAudience,
  type InvitationCommunity,
  type InvitationFilters,
  type InvitationSource,
  type LocationKind,
  type MinLevel,
} from "@/lib/domain/invitations";
import { SKILLS, SPORTS, type MyLevels, type SkillKey } from "@/lib/domain/levels";
import type { TagMap } from "@/lib/domain/tags";
import { zoneName } from "@/lib/domain/time-zones";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import {
  getRememberLocationPref,
  getSavedLocation,
  saveLocation,
  clearSavedLocation,
  setRememberLocationPref,
  type SavedLocation,
} from "@/lib/ui/saved-location-client";
import type { Reminder } from "@/lib/validators/reminder";

import { InvitationCard, InvitationDetails, whenLabel } from "./invitation-card";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";
const smallBtn =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";

type Coords = { lat: number; lng: number };
type SortKey = "soonest" | "nearest" | "newest";

/** Scope the tab to one community (its page's Invitations tab): only
 *  invitations hosted by or posted to it, and new ones default to it. */
export type InvitationScope = { communityId: string; communityName: string };


export function InvitationsTab({
  viewerId,
  initialInvitations,
  communities,
  tagMap,
  scope,
  initialOpenId = null,
}: {
  viewerId: string;
  initialInvitations: Invitation[];
  communities: InvitationCommunity[];
  tagMap: TagMap;
  scope?: InvitationScope;
  /** Open this one's details on arrival (?open=). */
  initialOpenId?: string | null;
}) {
  const router = useRouter();
  const [coords, setCoords] = useState<Coords | null>(null);
  const [located, setLocated] = useState<Invitation[] | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  // The current stamp (device or map) and how to describe it on the button.
  const [stamp, setStamp] = useState<SavedLocation | null>(null);
  const [locText, setLocText] = useState("");
  const [picking, setPicking] = useState(false);
  // First stamp ever: ask whether to remember it.
  const [askRemember, setAskRemember] = useState<SavedLocation | null>(null);
  const [filters, setFilters] = useState<InvitationFilters>(() =>
    scope ? { ...DEFAULT_INVITATION_FILTERS, communityId: scope.communityId } : DEFAULT_INVITATION_FILTERS
  );
  const [sort, setSort] = useState<SortKey>("soonest");
  const [showFilters, setShowFilters] = useState(false);
  const [myLevels, setMyLevels] = useState<MyLevels | null>(null);
  useEffect(() => {
    let live = true;
    void getMyLevels().then((l) => live && setMyLevels(l));
    return () => {
      live = false;
    };
  }, []);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Invitation | null>(null);
  const [joining, setJoining] = useState<Invitation | null>(null);
  const [openId, setOpenId] = useState(initialOpenId);

  // Server data is the source of truth; when location is on, the located
  // re-query (which includes distance + in-range Nearby invitations) wins.
  // `refetched` covers surfaces where router.refresh() doesn't reload the
  // list (the community page loads it client-side).
  const [refetched, setRefetched] = useState<Invitation[] | null>(null);
  const invitations = located ?? refetched ?? initialInvitations;
  const opened = openId ? invitations.find((i) => i.id === openId) : undefined;

  function describe(p: SavedLocation, restored: boolean): string {
    if (p.label) return `Near ${p.label.split(",")[0]}`;
    if (p.source === "device") return restored ? "Near your saved location" : "Near you";
    return "Near chosen spot";
  }

  async function applyPoint(p: SavedLocation, restored = false) {
    setLocError(null);
    const c = { lat: p.lat, lng: p.lng };
    setCoords(c);
    setStamp(p);
    setLocText(describe(p, restored));
    setPicking(false);
    if (!restored) {
      const pref = getRememberLocationPref();
      if (pref === "yes") saveLocation(p);
      else if (pref === null) setAskRemember(p);
    }
    setLocated(await getAvailableInvitations(c));
  }

  async function enableLocation() {
    setLocError(null);
    setLocating(true);
    try {
      const c = await getBrowserCoords();
      await applyPoint({ ...c, label: null, source: "device" });
    } catch (e) {
      setLocError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }
  // "Turn off" stops using a location here and forgets the saved stamp (so
  // it doesn't come back next visit); the remember preference itself stays.
  function disableLocation() {
    setCoords(null);
    setStamp(null);
    setLocText("");
    setPicking(false);
    setLocated(null);
    setFilters((f) => ({ ...f, maxDistanceKm: null }));
    setRefetched(null);
    if (sort === "nearest") setSort("soonest");
    clearSavedLocation();
  }

  // Re-use a remembered stamp on mount — never re-reads the device.
  useEffect(() => {
    const saved = getSavedLocation();
    if (!saved) return;
    // Deferred so the state updates happen outside the effect body.
    const t = setTimeout(() => void applyPoint(saved, true), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After a mutation: refresh the server list, and the located copy if on.
  async function refreshAll() {
    router.refresh();
    if (coords) setLocated(await getAvailableInvitations(coords));
    else setRefetched(await getAvailableInvitations(null));
  }

  const allTags = useMemo(
    () => Array.from(new Set(invitations.flatMap((i) => i.tags))).sort(),
    [invitations]
  );

  const shown = useMemo(() => {
    const list = filterInvitations(invitations, filters, viewerId, myLevels);
    const sorted = [...list];
    if (sort === "nearest") {
      sorted.sort(
        (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)
      );
    } else if (sort === "newest") {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      sorted.sort(
        (a, b) =>
          a.startDate.localeCompare(b.startDate) ||
          (a.scheduledTimes[0] ?? "").localeCompare(b.scheduledTimes[0] ?? "")
      );
    }
    return sorted;
  }, [invitations, filters, sort, viewerId, myLevels]);

  const activeFilterCount =
    (filters.communityId && !scope ? 1 : 0) +
    (filters.myLevel ? 1 : 0) +
    (filters.tag ? 1 : 0) +
    (filters.from ? 1 : 0) +
    (filters.to ? 1 : 0) +
    (filters.maxDistanceKm !== null ? 1 : 0);

  // Scoped to one community, only the viewer-relative sources make sense.
  const sourceOptions: ReadonlyArray<readonly [InvitationSource, string]> = scope
    ? [
        ["all", "All"],
        ["going", "Going"],
        ["mine", "Mine"],
      ]
    : [
        ["all", "All"],
        ["going", "Going"],
        ["mine", "Mine"],
        ["friends", "Friends"],
        ["communities", "Communities"],
        ["nearby", "Nearby"],
        ["public", "Anyone"],
      ];

  // New invitations from a community page default to that community: hosted
  // by it if the viewer may host for it, else posted to its members.
  const scopeCanHost =
    !!scope && communities.some((c) => c.id === scope.communityId && c.canHost);
  const createDefaults: InvitationFormDefaults | undefined = scope
    ? {
        hostCommunityId: scopeCanHost ? scope.communityId : "",
        audiences: ["community"],
        audienceCommunityIds: [scope.communityId],
      }
    : undefined;

  return (
    <div className="flex flex-col gap-4 pb-4">
      <header className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm text-zinc-500">
            {scope
              ? `Activities hosted by or posted to ${scope.communityName}.`
              : "Join activities from friends, your communities, and people nearby."}
          </p>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className={`${primaryBtn} shrink-0`}
          >
            + New invitation
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-2">
        <input
          type="search"
          value={filters.query}
          onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
          placeholder="Search name, place, host, tag…"
          className={inputCls}
          aria-label="Search invitations"
        />
        <div className="flex gap-1 overflow-x-auto pb-1">
          {sourceOptions.map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setFilters((f) => ({ ...f, source: v }))}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                filters.source === v
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={smallBtn}
            aria-expanded={showFilters}
          >
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>
          {coords ? (
            <>
              <button
                type="button"
                onClick={() => setPicking((p) => !p)}
                className={`${smallBtn} max-w-[14rem] truncate`}
                aria-expanded={picking}
                title="Change location"
              >
                📍 {locText}
              </button>
              <button type="button" onClick={disableLocation} className={smallBtn}>
                Turn off
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void enableLocation()}
                disabled={locating}
                className={smallBtn}
              >
                {locating ? "Locating…" : "📍 Use my location"}
              </button>
              <button
                type="button"
                onClick={() => setPicking((p) => !p)}
                className={smallBtn}
                aria-expanded={picking}
              >
                🗺 Choose on map
              </button>
            </>
          )}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="ml-auto rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            aria-label="Sort invitations"
          >
            <option value="soonest">Soonest</option>
            {coords && <option value="nearest">Nearest</option>}
            <option value="newest">Newest</option>
          </select>
        </div>
        {locError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {locError}
          </p>
        )}
        {picking && (
          <NearPointPicker
            initial={coords}
            initialLabel={stamp?.label ?? null}
            radiusKm={filters.maxDistanceKm}
            applyLabel="Search near here"
            onApply={(c, label, source) => void applyPoint({ ...c, label, source })}
            onCancel={() => setPicking(false)}
          />
        )}
        {askRemember && (
          <RememberLocationPrompt
            purpose="invitations"
            point={askRemember}
            onAnswer={(remember) => {
              setRememberLocationPref(remember ? "yes" : "no");
              if (remember) saveLocation(askRemember);
              setAskRemember(null);
            }}
          />
        )}
        {showFilters && (
          <FiltersPanel
            filters={filters}
            setFilters={setFilters}
            communities={scope ? [] : communities}
            tags={allTags}
            hasLocation={coords !== null}
          />
        )}
      </div>

      {openId && !opened && (
        <p role="status" className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800">
          That invitation isn&rsquo;t open anymore.
        </p>
      )}

      {shown.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {invitations.length === 0
            ? scope
              ? `No invitations for ${scope.communityName} yet. Post one to invite its members.`
              : "No invitations yet. Post one to invite friends, a community, or people nearby."
            : "No invitations match these filters."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((inv) => (
            <InvitationCard key={inv.id} inv={inv} onOpen={() => setOpenId(inv.id)} />
          ))}
        </ul>
      )}

      {opened && !editing && !joining && (
        <InvitationDetails
          key={opened.id}
          inv={opened}
          viewerId={viewerId}
          tagMap={tagMap}
          myLevels={myLevels}
          onClose={() => setOpenId(null)}
          onJoin={() => setJoining(opened)}
          onEdit={() => setEditing(opened)}
          onChanged={() => void refreshAll()}
        />
      )}

      {(creating || editing) && (
        <InvitationFormModal
          existing={editing}
          defaults={editing ? undefined : createDefaults}
          communities={communities}
          tagMap={tagMap}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
            void refreshAll();
          }}
        />
      )}

      {joining && (
        <AddToCalendarModal
          inv={joining}
          onClose={() => setJoining(null)}
          onDone={() => {
            setJoining(null);
            void refreshAll();
          }}
        />
      )}
    </div>
  );
}

// --- filters -----------------------------------------------------------------


function FiltersPanel({
  filters,
  setFilters,
  communities,
  tags,
  hasLocation,
}: {
  filters: InvitationFilters;
  setFilters: React.Dispatch<React.SetStateAction<InvitationFilters>>;
  communities: InvitationCommunity[];
  tags: string[];
  hasLocation: boolean;
}) {
  const selCls =
    "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <div className="grid grid-cols-2 gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      {communities.length > 0 && (
        <label className="col-span-2 flex flex-col gap-1 text-xs text-zinc-500">
          Community
          <select
            value={filters.communityId}
            onChange={(e) => setFilters((f) => ({ ...f, communityId: e.target.value }))}
            className={selCls}
          >
            <option value="">Any</option>
            {communities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Level
        <select
          value={filters.myLevel ? "mine" : ""}
          onChange={(e) => setFilters((f) => ({ ...f, myLevel: e.target.value === "mine" }))}
          className={selCls}
        >
          <option value="">Any</option>
          <option value="mine">My level</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Tag
        <select
          value={filters.tag}
          onChange={(e) => setFilters((f) => ({ ...f, tag: e.target.value }))}
          className={selCls}
        >
          <option value="">Any</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        From
        <input
          type="date"
          value={filters.from}
          onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
          className={selCls}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        To
        <input
          type="date"
          value={filters.to}
          onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
          className={selCls}
        />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-zinc-500">
        Distance
        <select
          value={filters.maxDistanceKm ?? ""}
          disabled={!hasLocation}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              maxDistanceKm: e.target.value === "" ? null : Number(e.target.value),
            }))
          }
          className={selCls}
        >
          <option value="">{hasLocation ? "Any distance" : "Set a location to filter by distance"}</option>
          {[2, 5, 10, 25, 50, 100, 250].map((km) => (
            <option key={km} value={km}>
              Within {km} km
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() =>
          setFilters((f) => ({ ...DEFAULT_INVITATION_FILTERS, query: f.query, source: f.source }))
        }
        className={`${smallBtn} col-span-2 justify-self-start`}
      >
        Clear filters
      </button>
    </div>
  );
}

// --- add to calendar (reminders) --------------------------------------------

export function AddToCalendarModal({
  inv,
  onClose,
  onDone,
}: {
  inv: Invitation;
  onClose: () => void;
  onDone: () => void;
}) {
  useBodyScrollLock();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const bound = addInvitationToCalendarFormAction.bind(null, inv.id);
  const [state, formAction, isPending] = useActionState(bound, null);

  useEffect(() => {
    if (state && "ok" in state) onDone();
  }, [state, onDone]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <form
        action={formAction}
        className="flex max-h-[90svh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-xl bg-white p-5 sm:rounded-xl dark:bg-zinc-950 [&>*]:shrink-0"
      >
        <h2 className="text-lg font-semibold tracking-tight">Add “{inv.name}” to your calendar</h2>
        <p className="break-words text-xs text-zinc-500">
          {LOCATION_KIND[inv.locationKind].emoji} {inv.locationName} · {whenLabel(inv)}
        </p>
        <RemindersField reminders={reminders} setReminders={setReminders} />
        {state && "error" in state && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={smallBtn}>
            Cancel
          </button>
          <button type="submit" disabled={isPending} className={primaryBtn}>
            {isPending ? "Adding…" : "Add to my calendar"}
          </button>
        </div>
      </form>
    </div>
  );
}

// --- create / edit form -----------------------------------------------------

function PlaceSearch({
  label,
  placeholder,
  text,
  onText,
  onFind,
  searching,
  found = false,
  results,
  onPick,
}: {
  label: string;
  placeholder: string;
  text: string;
  onText: (v: string) => void;
  onFind: () => void;
  searching: boolean;
  found?: boolean;
  results: GeocodeResult[] | null;
  onPick: (r: GeocodeResult) => void;
}) {
  return (
    <>
      <label className="block">
        <span className="text-sm font-medium">{label}</span>
        <div className="flex gap-2">
          <input
            type="text"
            name="locationName"
            required
            maxLength={500}
            value={text}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onFind();
              }
            }}
            placeholder={placeholder}
            className={inputCls}
          />
          <button
            type="button"
            onClick={onFind}
            disabled={searching || text.trim().length < 3}
            className={`${smallBtn} mt-1 shrink-0 self-start`}
          >
            {searching ? "Finding…" : found ? "✓ Found" : "Find"}
          </button>
        </div>
      </label>
      {results && (
        <ul className="flex flex-col overflow-hidden rounded-md border border-zinc-200 text-xs dark:border-zinc-800">
          {results.map((r, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Choose friends to invite; best friends come first, and one tap picks them all. */
function FriendPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [friends, setFriends] = useState<Array<{ id: string; name: string; best: boolean }> | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    let live = true;
    void getSocialOverview().then((all) => {
      if (!live) return;
      setFriends(
        all
          .filter((f) => f.status === "accepted")
          .map((f) => ({
            id: f.otherId,
            name: f.otherDisplayName || (f.otherUsername ? `@${f.otherUsername}` : "Someone"),
            best: f.best,
          }))
      );
    });
    return () => {
      live = false;
    };
  }, []);
  if (!friends) return <p className="text-sm text-zinc-500">Loading friends…</p>;
  if (friends.length === 0) return <p className="text-sm text-zinc-500">You haven’t added any friends yet.</p>;
  // Someone who is no longer a friend can't be invited again.
  const chosen = value.filter((id) => friends.some((f) => f.id === id));
  const best = friends.filter((f) => f.best).map((f) => f.id);
  const allBest = best.length > 0 && best.every((id) => chosen.includes(id));
  const q = query.trim().toLowerCase();
  const chipCls = (on: boolean) =>
    `min-h-9 touch-manipulation rounded-full border px-3 text-xs ${
      on
        ? "border-zinc-900 bg-zinc-100 font-medium text-zinc-900 dark:border-zinc-50 dark:bg-zinc-800 dark:text-zinc-50"
        : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
    }`;
  return (
    <div className="flex flex-col gap-2">
      {chosen.map((id) => (
        <input key={id} type="hidden" name="people" value={id} />
      ))}
      {friends.length > 8 && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search friends"
          aria-label="Search friends"
          className={inputCls}
        />
      )}
      <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Friends to invite">
        {best.length > 1 && !q && (
          <button
            type="button"
            aria-pressed={allBest}
            onClick={() =>
              onChange(allBest ? chosen.filter((id) => !best.includes(id)) : [...new Set([...chosen, ...best])])
            }
            className={chipCls(allBest)}
          >
            {allBest ? "✓ " : ""}★ All best friends
          </button>
        )}
        {friends
          .filter((f) => f.name.toLowerCase().includes(q))
          .map((f) => {
            const on = chosen.includes(f.id);
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? chosen.filter((x) => x !== f.id) : [...chosen, f.id])}
                className={chipCls(on)}
              >
                {on ? "✓ " : ""}
                {f.best ? "★ " : ""}
                {f.name}
              </button>
            );
          })}
      </div>
    </div>
  );
}

/** Pre-selected host/audience for a NEW invitation (ignored when editing). */
export type InvitationFormDefaults = {
  hostCommunityId?: string;
  audiences?: InvitationAudience[];
  audienceCommunityIds?: string[];
  /** Prefill from an adventure (0097); adventureId links the two. */
  adventureId?: string;
  name?: string;
  notes?: string;
  locationName?: string;
  coords?: Coords;
  /** Suggested if they choose a minimum; new invitations start at all levels. */
  minLevel?: MinLevel;
  startDate?: string;
  endDate?: string | null;
  startTime?: string;
};

export function InvitationFormModal({
  existing,
  defaults,
  communities,
  tagMap,
  onClose,
  onSaved,
}: {
  existing: Invitation | null;
  defaults?: InvitationFormDefaults;
  communities: InvitationCommunity[];
  tagMap: TagMap;
  onClose: () => void;
  onSaved: () => void;
}) {
  useBodyScrollLock();
  const todayStr = new Date().toISOString().slice(0, 10);
  const boundAction = existing
    ? updateInvitationFormAction.bind(null, existing.id)
    : createInvitationFormAction;
  const [state, formAction, isPending] = useActionState(boundAction, null);

  useEffect(() => {
    if (state && "ok" in state) onSaved();
  }, [state, onSaved]);

  const hostable = communities.filter((c) => c.canHost);
  const [hostCommunityId, setHostCommunityId] = useState<string>(
    existing?.hostCommunityId ?? defaults?.hostCommunityId ?? ""
  );
  const [audiences, setAudiences] = useState<InvitationAudience[]>(
    existing?.audiences ?? defaults?.audiences ?? ["friends"]
  );
  const [communityIds, setCommunityIds] = useState<string[]>(
    existing?.audienceCommunityIds ?? defaults?.audienceCommunityIds ?? []
  );
  const unit = useDistanceUnit();
  const [hasMin, setHasMin] = useState(!!existing?.minLevel);
  const [min, setMin] = useState<MinLevel>(
    existing?.minLevel ?? defaults?.minLevel ?? { skill: "hiking", level: 25 }
  );
  const [kind, setKind] = useState<LocationKind>(existing?.locationKind ?? "public");
  const onMap = kind === "public";
  const [details, setDetails] = useState(existing?.details ?? "");
  const [people, setPeople] = useState<string[]>(existing?.invitedIds ?? []);
  const [byApproval, setByApproval] = useState(existing?.byApproval ?? false);
  const locationRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<Coords | null>(
    existing?.latitude != null && existing?.longitude != null
      ? { lat: existing.latitude, lng: existing.longitude }
      : (existing?.areaPoint ?? defaults?.coords ?? null)
  );
  const [radiusKm, setRadiusKm] = useState<string>(
    existing?.radiusKm != null ? String(existing.radiusKm) : "10"
  );
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  // A private place from before areas existed has none: start blank.
  const [locationText, setLocationText] = useState(
    existing ? (existing.locationKind === "private" && !existing.areaPoint ? "" : existing.locationName) : (defaults?.locationName ?? "")
  );
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Look up the typed place (on demand only — Nominatim forbids
  // search-as-you-type) and offer the matches to pin.
  async function findPlace() {
    setLocError(null);
    setResults(null);
    setSearching(true);
    try {
      const res = await geocodeAddress(locationText);
      if ("error" in res) setLocError(res.error);
      else if (res.results.length === 0) setLocError("No matches — try adding a city or street.");
      else if (res.results.length === 1) pickResult(res.results[0]);
      else setResults(res.results);
    } finally {
      setSearching(false);
    }
  }
  function pickResult(r: GeocodeResult) {
    setCoords({ lat: r.lat, lng: r.lng });
    setResults(null);
    // An area says which one it found ("99501, Anchorage, Alaska").
    if (kind === "private") return setLocationText(r.label.split(", ").slice(0, 3).join(", "));
    // Keep what the host typed; only fill the name in when it was blank.
    if (!locationText.trim()) setLocationText(r.label.slice(0, 200));
  }

  // A community-hosted invitation can't target "friends"; a person can only
  // target "community" if they belong to one.
  const audienceOptions: Array<readonly [InvitationAudience, string]> = (
    [
      ["friends", AUDIENCE_LABEL.friends],
      ["people", AUDIENCE_LABEL.people],
      ["community", AUDIENCE_LABEL.community],
      ["nearby", AUDIENCE_LABEL.nearby],
      ["public", AUDIENCE_LABEL.public],
    ] as Array<readonly [InvitationAudience, string]>
  ).filter(([v]) => {
    if (v === "friends" || v === "people") return !hostCommunityId;
    if (v === "nearby") return kind !== "online"; // measured from the pin or area
    if (v === "community") return Boolean(hostCommunityId) || communities.length > 0;
    return true;
  });
  // Several audiences can be combined; "Anyone" already covers everyone, so it
  // stands alone (picking it clears the others and vice versa).
  const availableAudiences = audiences.filter((a) =>
    audienceOptions.some(([v]) => v === a)
  );
  const effectiveAudiences: InvitationAudience[] =
    availableAudiences.length > 0 ? availableAudiences : [audienceOptions[0][0]];
  const hasAudience = (a: InvitationAudience) => effectiveAudiences.includes(a);

  function toggleAudience(a: InvitationAudience) {
    if (a === "public") {
      setAudiences(["public"]);
      return;
    }
    // All friends already covers some of them.
    const other = a === "friends" ? "people" : a === "people" ? "friends" : null;
    const without = effectiveAudiences.filter((x) => x !== "public" && x !== other);
    const next = without.includes(a) ? without.filter((x) => x !== a) : [...without, a];
    if (next.length === 0) return; // keep at least one
    setAudiences(next);
    if (a === "community" && next.includes("community") && communityIds.length === 0 && communities[0]) {
      setCommunityIds([communities[0].id]);
    }
  }
  function toggleCommunity(id: string) {
    setCommunityIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  async function locate() {
    setLocError(null);
    setLocating(true);
    try {
      setCoords(await getBrowserCoords());
    } catch (e) {
      setLocError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }

  // Edit the host's own times, not the ones moved to this viewer's zone.
  const was = existing ? (existing.hostSchedule ?? existing) : null;
  const initialValues: ActivityFormInitial = {
    name: existing?.name ?? defaults?.name ?? "",
    notes: existing?.notes ?? defaults?.notes ?? null,
    rhythm: was?.rhythm ?? { type: "single" },
    priority: 2,
    scheduled_times: was?.scheduledTimes ?? [defaults?.startTime ?? "18:00"],
    scheduled_end_times: was?.scheduledEndTimes ?? [""],
    default_skill_tags: existing?.tags ?? [],
    start_date: was?.startDate ?? defaults?.startDate ?? todayStr,
    end_date: was?.endDate ?? defaults?.endDate ?? null,
    reminders: [] as unknown as ActivityFormInitial["reminders"],
    track_on_grid: false,
    rollover_missed_days: false,
    rollover_change_rhythm: false,
    auto_archive: false,
    pinned: false,
    auto_resolve: false,
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-zinc-950">
      <form
        action={formAction}
        onSubmit={(e) => {
          if (kind === "online" || coords) return;
          e.preventDefault();
          setLocError(onMap ? "Pin the place first: tap Find, or tap the map." : "Tap Find first.");
          locationRef.current?.scrollIntoView({ block: "center" });
        }}
        // shrink-0: a column this long squeezes its boxes (Host lost half its
        // height on phones) unless they're told not to.
        className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-3 overflow-y-auto p-6 [&>*]:shrink-0"
      >
        <button
          type="button"
          onClick={onClose}
          className="self-start text-sm text-zinc-500 underline-offset-2 hover:underline"
        >
          ← Back
        </button>
        <h2 className="text-2xl font-semibold tracking-tight">
          {existing ? "Edit invitation" : "New invitation"}
        </h2>

        <input type="hidden" name="hostCommunityId" value={hostCommunityId} />
        {!existing && defaults?.adventureId && (
          <input type="hidden" name="adventureId" value={defaults.adventureId} />
        )}
        {effectiveAudiences.map((a) => (
          <input key={a} type="hidden" name="audiences" value={a} />
        ))}
        {hasAudience("community") &&
          (hostCommunityId ? [hostCommunityId] : communityIds).map((id) => (
            <input key={id} type="hidden" name="audienceCommunityIds" value={id} />
          ))}
        {hasMin && (
          <>
            <input type="hidden" name="minLevelSkill" value={min.skill} />
            <input type="hidden" name="minLevel" value={min.level} />
          </>
        )}
        <input type="hidden" name="latitude" value={kind !== "online" && coords ? String(coords.lat) : ""} />
        <input type="hidden" name="longitude" value={kind !== "online" && coords ? String(coords.lng) : ""} />

        {!existing && hostable.length > 0 && (
          <select
            value={hostCommunityId}
            onChange={(e) => setHostCommunityId(e.target.value)}
            className={`${inputCls} min-h-11`}
            aria-label="Host"
          >
            <option value="">Host: me</option>
            {hostable.map((c) => (
              <option key={c.id} value={c.id}>
                Host: {c.name}
              </option>
            ))}
          </select>
        )}

        <ActivityFormFields
          initialValues={initialValues}
          tagMap={tagMap}
          showPriority={false}
          showStreaks={false}
          showPinned={false}
          showReminders={false}
          showRollover={false}
          showCompletionMode={false}
          showGoal={false}
        />

        {existing?.hostSchedule && existing.timeZone && (
          <p className="text-xs text-zinc-500">These times are in {zoneName(existing.timeZone)}.</p>
        )}

        <input type="hidden" name="locationKind" value={kind} />
        <div ref={locationRef} className="flex flex-col gap-3">
          <Segmented
            options={LOCATION_KINDS.map((k) => [k, `${LOCATION_KIND[k].emoji} ${LOCATION_KIND[k].label}`] as const)}
            value={kind}
            onChange={(v) => {
              if (v === kind) return;
              // A place's name and exact pin don't carry over to an area.
              if (kind !== "online" || v === "private") {
                setLocationText("");
                setCoords(null);
              }
              setResults(null);
              setKind(v as LocationKind);
              setLocError(null);
            }}
          />
          {kind === "private" && (
            <PlaceSearch
              label="Zip code or city"
              placeholder="e.g. 99501"
              text={locationText}
              onText={(t) => {
                setLocationText(t);
                setCoords(null);
              }}
              onFind={() => void findPlace()}
              searching={searching}
              found={!!coords}
              results={results}
              onPick={pickResult}
            />
          )}
          {!onMap && locError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {locError}
            </p>
          )}
          {!onMap && (
            <label className="block">
              <span className="text-sm font-medium">{kind === "online" ? "Link or where to join" : "Where to go"}</span>
              <textarea
                name="locationDetails"
                required
                rows={3}
                maxLength={500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={
                  kind === "online" ? "e.g. https://… or the server and channel" : "e.g. 12 Oak St, side door"
                }
                className={inputCls}
              />
              <span className="text-xs text-zinc-500">Only people who are going see this.</span>
            </label>
          )}
          {onMap && (
            <>
              <PlaceSearch
                label="Location"
                placeholder="e.g. Riverside Park, north entrance"
                text={locationText}
                onText={setLocationText}
                onFind={() => void findPlace()}
                searching={searching}
                results={results}
                onPick={pickResult}
              />
              <LocationMapLazy
                point={coords}
                radiusKm={hasAudience("nearby") ? Number(radiusKm) || null : null}
                onPick={(p) => setCoords(p)}
              />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void locate()}
                  disabled={locating}
                  className={smallBtn}
                >
                  {locating ? "Locating…" : coords ? "📍 Update to my current location" : "📍 Use my current location"}
                </button>
                {coords && (
                  <>
                    <span className="text-zinc-500">
                      Pinned at {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCoords(null)}
                      className="text-zinc-500 underline-offset-2 hover:underline"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
              {locError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {locError}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="Who to invite">
          {audienceOptions.map(([v, label]) => {
            const on = hasAudience(v);
            return (
              <button
                key={v}
                type="button"
                aria-pressed={on}
                onClick={() => toggleAudience(v)}
                className={`touch-manipulation rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  on
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                {on && v !== "public" ? "✓ " : ""}
                {label}
              </button>
            );
          })}
        </div>
        {hasAudience("people") && <FriendPicker value={people} onChange={setPeople} />}
        {hasAudience("community") && !hostCommunityId && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Communities to invite">
            {communities.map((c) => {
              const on = communityIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCommunity(c.id)}
                  className={`touch-manipulation rounded-full border px-3 py-1 text-xs transition-colors ${
                    on
                      ? "border-zinc-900 bg-zinc-100 font-medium text-zinc-900 dark:border-zinc-50 dark:bg-zinc-800 dark:text-zinc-50"
                      : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {c.name}
                </button>
              );
            })}
          </div>
        )}
        {hasAudience("nearby") && (
          <label className="flex items-center gap-2 text-sm">
            Within
            <input
              type="number"
              name="radiusKm"
              min={1}
              max={1000}
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              className="w-20 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            km of the {onMap ? "pinned location" : "area"}
          </label>
        )}

        <input type="hidden" name="joinMode" value={byApproval ? "approval" : "open"} />
        <Segmented
          options={[
            ["open", "Anyone invited can join"],
            ["approval", "I approve who joins"],
          ]}
          value={byApproval ? "approval" : "open"}
          onChange={(v) => setByApproval(v === "approval")}
        />

        <Segmented
          options={[
            ["all", "All levels"],
            ["min", "Minimum level"],
          ]}
          value={hasMin ? "min" : "all"}
          onChange={(v) => setHasMin(v === "min")}
        />
        {hasMin && (
          <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <select
              value={min.skill}
              onChange={(e) => setMin((m) => ({ ...m, skill: e.target.value as SkillKey }))}
              aria-label="Skill"
              className={inputCls}
            >
              {SKILLS.map((s) => (
                <option key={s.key} value={s.key}>
                  {SPORTS[s.sport].emoji} {s.name}
                </option>
              ))}
            </select>
            <LevelSlider
              label="Minimum"
              skill={min.skill}
              value={min.level}
              onChange={(level) => setMin((m) => ({ ...m, level }))}
              unit={unit}
            />
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          Spots
          <input
            type="number"
            name="capacity"
            min={1}
            max={10000}
            defaultValue={existing?.capacity ?? ""}
            placeholder="No limit"
            className="w-28 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>

        {state && "error" in state && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {isPending ? "Saving…" : existing ? "Save invitation" : "Post invitation"}
          </button>
        </div>
      </form>
    </div>
  );
}
