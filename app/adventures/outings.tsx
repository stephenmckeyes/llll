"use client";

// ---------------------------------------------------------------------------
// Outings: each time you did an adventure (0108). OutingModal is the popup to
// log or edit one (date, time, rating + review, that day's hazards, terrain);
// MyOutings lists yours on the adventure.
// ---------------------------------------------------------------------------

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import {
  deleteOuting,
  getAdventureConditions,
  saveOuting,
  type AdventureCondition,
} from "@/app/actions/adventures";
import { checkTerrain } from "@/app/actions/terrain";
import { TimeBoxes } from "@/app/_components/cardio-fields";
import type { Adventure, Hazard, Outing } from "@/lib/domain/adventures";
import { cardioToDraft, draftTime, formatClock } from "@/lib/domain/cardio";
import { formatFreefall, formatJumps } from "@/lib/domain/skydiving";
import { TERRAIN_KEYS, terrainSchema, type Terrain } from "@/lib/domain/terrain";

import { HazardPicker } from "./hazard-picker";
import { TerrainRows, hasTerrain } from "./terrain-section";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const smallBtn =
  "rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const legendCls = "text-sm font-medium";

export const outingDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-amber-500" aria-label={`${rating} of 5 stars`}>
      {"★".repeat(rating)}
      <span className="text-zinc-300 dark:text-zinc-700">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export function OutingModal({
  adventure: a,
  outing,
  myTerrain,
  userId,
  todayStr,
  onClose,
  onSaved,
}: {
  adventure: Adventure;
  /** Null = log a new one. */
  outing: Outing | null;
  /** The viewer's earlier terrain check, if any. */
  myTerrain: Terrain | null;
  userId: string;
  todayStr: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const [day, setDay] = useState(outing?.on ?? todayStr);
  const [time, setTime] = useState(() => {
    const { h, m, s } = cardioToDraft({ timeSec: outing?.timeSec ?? null }, "km", "kg");
    return { h, m, s };
  });
  const skydive = a.category === "skydive";
  const [jumps, setJumps] = useState(String(outing?.jumps ?? 1));
  const [freefall, setFreefall] = useState(outing?.freefallSec ? String(Math.round(outing.freefallSec / 6) / 10) : "");
  const [rating, setRating] = useState<number | null>(outing?.rating ?? null);
  const [review, setReview] = useState(outing?.review ?? "");
  const [hazards, setHazards] = useState<Hazard[] | null>(null);
  const [note, setNote] = useState("");
  const [terrainOpen, setTerrainOpen] = useState(false);
  const [terrain, setTerrain] = useState<Partial<Terrain>>(myTerrain ?? {});
  // Editing: the report already made for that day, so it can be changed here.
  const [had, setHad] = useState<AdventureCondition | null>(null);
  const [loading, setLoading] = useState(outing !== null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!outing) return;
    let live = true;
    void getAdventureConditions(a.id).then((rs) => {
      if (!live) return;
      const r = rs.find((x) => x.userId === userId && x.observedOn === outing.on) ?? null;
      setHad(r);
      setHazards(r?.hazards ?? null);
      setNote(r?.body ?? "");
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [a.id, outing, userId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sameDay = a.outings.some((o) => o.on === day && o.id !== outing?.id);

  function save() {
    setError(null);
    if (hazards?.includes("other") && !note.trim()) return setError("Say what the other hazard was.");
    const answered = terrainOpen && TERRAIN_KEYS.some((k) => terrain[k] !== undefined);
    const full = terrainSchema.safeParse(terrain);
    if (answered && !full.success) return setError("Answer every terrain row, or close it.");
    const changed = answered && full.success && TERRAIN_KEYS.some((k) => full.data[k] !== myTerrain?.[k]);
    start(async () => {
      const r = await saveOuting(a.id, outing?.id ?? null, {
        on: day,
        timeSec: skydive ? null : draftTime(time),
        ...(skydive ? { jumps: Number(jumps), freefallSec: Math.round(Number(freefall) * 60) } : {}),
        rating,
        review,
        condition: hazards ? { hazards, body: note } : null,
        dropConditionId: had && (hazards === null || had.observedOn !== day) ? had.id : null,
      });
      if ("error" in r) return setError(r.error);
      // After the outing: only people who did it can check its terrain.
      if (changed) {
        const t = await checkTerrain(a.id, full.data, "", false).catch(() => ({ error: "" }));
        if ("error" in t) window.alert("Your outing is saved, but the terrain isn't. You can add it on the adventure.");
      }
      router.refresh();
      onSaved();
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="outing-title"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="shrink-0 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="outing-title" className="text-lg font-semibold tracking-tight">
            {outing ? "Edit your outing" : "Log your outing"}
          </h2>
          <p className="truncate text-sm text-zinc-500">{a.name}</p>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <label className="flex flex-col gap-0.5 text-[11px] text-zinc-500">
              Date
              <input
                type="date"
                value={day}
                max={todayStr}
                onChange={(e) => setDay(e.target.value)}
                className={`${inputCls} !w-40 text-zinc-900 dark:text-zinc-50`}
              />
            </label>
            {skydive ? (
              <>
                <label className="flex flex-col gap-0.5 text-[11px] text-zinc-500">
                  Jumps
                  <input
                    value={jumps}
                    onChange={(e) => setJumps(e.target.value)}
                    inputMode="numeric"
                    className={`${inputCls} !w-20 text-zinc-900 dark:text-zinc-50`}
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[11px] text-zinc-500">
                  Freefall, minutes
                  <input
                    value={freefall}
                    onChange={(e) => setFreefall(e.target.value)}
                    inputMode="decimal"
                    className={`${inputCls} !w-24 text-zinc-900 dark:text-zinc-50`}
                  />
                </label>
              </>
            ) : (
              <TimeBoxes value={time} onChange={setTime} label="Time it took" />
            )}
          </div>
          {sameDay && (
            <p className="-mt-3 text-xs text-amber-700 dark:text-amber-300">
              You already logged this day. Saving adds a second one.
            </p>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className={legendCls}>Rating and review</legend>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rating === n}
                  aria-label={`${n} star${n === 1 ? "" : "s"}`}
                  onClick={() => setRating(rating === n ? null : n)}
                  className={`px-1 text-3xl leading-none ${
                    rating !== null && n <= rating ? "text-amber-500" : "text-zinc-300 dark:text-zinc-700"
                  }`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              value={review}
              onChange={(e) => setReview(e.target.value)}
              maxLength={2000}
              rows={3}
              aria-label="Review"
              placeholder="How was it? Tips for others?"
              className={inputCls}
            />
          </fieldset>

          <fieldset className="flex flex-col gap-2" disabled={loading}>
            <legend className={legendCls}>Hazards that day</legend>
            <HazardPicker category={a.category} value={hazards} onChange={setHazards} note={note} onNote={setNote} />
          </fieldset>
          {hasTerrain(a.category) && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                aria-expanded={terrainOpen}
                onClick={() => setTerrainOpen((o) => !o)}
                className={`${smallBtn} text-left`}
              >
                {terrainOpen ? "− Terrain" : "+ Terrain: climbing, cliffs, rivers, snow, altitude"}
              </button>
              {terrainOpen && <TerrainRows value={terrain} onChange={setTerrain} />}
            </div>
          )}
          <p className="text-xs text-zinc-500">
            Only the date is needed. Reviews, hazards and terrain are shown to everyone; your {skydive ? "jumps stay" : "time stays"} private.
          </p>
        </div>

        <div className="shrink-0 border-t border-zinc-200 p-3 dark:border-zinc-800">
          {error && (
            <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={pending} className={smallBtn}>
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={pending || loading || !day || day > todayStr}
              className={primaryBtn}
            >
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MyOutings({
  outings,
  onEdit,
  onDeleted,
}: {
  outings: Outing[];
  onEdit: (o: Outing) => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (outings.length === 0) return null;
  const link = "py-1 underline-offset-2 hover:underline disabled:opacity-50";
  return (
    <section>
      <h3 className="text-xs text-zinc-500">Your outings</h3>
      <ul className="mt-1 flex flex-col gap-1">
        {(all ? outings : outings.slice(0, 3)).map((o) => (
          <li key={o.id} className="rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="font-medium">{outingDate(o.on)}</span>
              {o.jumps !== null && (
                <span className="tabular-nums text-zinc-500">
                  {formatJumps(o.jumps)}
                  {o.freefallSec ? `, ${formatFreefall(o.freefallSec)} of freefall` : ""}
                </span>
              )}
              {o.timeSec !== null && <span className="tabular-nums text-zinc-500">{formatClock(o.timeSec)}</span>}
              {o.rating !== null && <Stars rating={o.rating} />}
              <span className="ml-auto flex gap-3 text-xs text-zinc-500">
                <button type="button" disabled={pending} onClick={() => onEdit(o)} className={link}>
                  {o.rating === null ? "Add details" : "Edit"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm(`Delete your outing on ${outingDate(o.on)}${o.rating ? " and its review" : ""}?`))
                      return;
                    setError(null);
                    start(async () => {
                      const r = await deleteOuting(o.id);
                      if ("error" in r) return setError(r.error);
                      onDeleted();
                      router.refresh();
                    });
                  }}
                  className={link}
                >
                  Delete
                </button>
              </span>
            </div>
            {o.review && <p className="mt-0.5 whitespace-pre-wrap break-words">{o.review}</p>}
          </li>
        ))}
      </ul>
      {outings.length > 3 && (
        <button type="button" onClick={() => setAll((s) => !s)} className="py-1 text-xs font-medium underline underline-offset-2">
          {all ? "Show fewer" : `Show all ${outings.length}`}
        </button>
      )}
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
    </section>
  );
}
