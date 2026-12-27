"use client";

// Terrain on an adventure: what's there (new-to-you first), who has checked it,
// and the form to check it. "Terrain not checked" is always said out loud.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { addTerrainExperience, checkTerrain, type AdventureTerrain } from "@/app/actions/terrain";
import type { AdventureCategory } from "@/lib/domain/adventures";
import {
  TERRAIN,
  terrainItems,
  terrainSchema,
  type Terrain,
  type TerrainItem,
} from "@/lib/domain/terrain";

const smallBtn =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const primaryBtn =
  "rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const beyondCls = "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200";

/** Outings where terrain is worth asking about. */
export const hasTerrain = (c: AdventureCategory) =>
  ["hike", "climb", "run", "bike", "ski", "camp"].includes(c);

/** One line for a list card. */
export function TerrainLine({ state, done }: { state: AdventureTerrain | undefined; done: Terrain }) {
  if (!state?.terrain) return <span className="text-xs text-zinc-500">Terrain not checked</span>;
  const items = terrainItems(state.terrain, done);
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1 text-xs">
      {items.map((i) => (
        <span
          key={i.key}
          className={`rounded px-1.5 py-0.5 ${i.beyond ? `font-medium ${beyondCls}` : "bg-zinc-100 dark:bg-zinc-800"}`}
        >
          {i.beyond ? "New to you: " : ""}
          {i.name}, {i.text.charAt(0).toLowerCase() + i.text.slice(1)}
        </span>
      ))}
    </span>
  );
}

export function TerrainSection({
  adventureId,
  state,
  done,
  didIt,
  isAdmin,
}: {
  adventureId: string;
  state: AdventureTerrain | undefined;
  /** Hardest of each kind the viewer has done. */
  done: Terrain;
  /** The viewer did this adventure, so they can check it. */
  didIt: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<"check" | "settle" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const items = state?.terrain ? terrainItems(state.terrain, done) : [];

  function haveDone(i: TerrainItem) {
    setError(null);
    start(async () => {
      const r = await addTerrainExperience({ [i.key]: i.step });
      if ("error" in r) setError(r.error);
      else router.refresh();
    });
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs uppercase tracking-wide text-zinc-500">Terrain</h3>
      {!state?.terrain ? (
        <p>
          <span className="font-medium">Terrain not checked.</span>{" "}
          {didIt
            ? "Be the first to say what's there."
            : "Nobody has said what's there yet. Do it and you can be the first."}
        </p>
      ) : (
        <>
          {items.length === 0 && <p>Nothing technical: no scrambling, drops, rivers, snow or altitude.</p>}
          {items.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {items.map((i) => (
                <li
                  key={i.key}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 ${
                    i.beyond ? beyondCls : "bg-zinc-100 dark:bg-zinc-900"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="font-medium">{i.name}:</span> {i.text.toLowerCase()}
                    {state.disputed.includes(i.key) ? " (people disagree)" : ""}
                  </span>
                  {i.beyond && (
                    <span className="flex items-center gap-2 text-xs">
                      <span className="font-medium">New to you</span>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => haveDone(i)}
                        className="rounded border border-current px-2 py-1 disabled:opacity-50"
                      >
                        I&rsquo;ve done this elsewhere
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-zinc-500">
            {[
              state.settled ? "Confirmed by an admin" : null,
              state.people > 0 ? `Checked by ${state.people} ${state.people === 1 ? "person" : "people"}` : null,
              "Can change with the season",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </>
      )}
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
      {isAdmin && state && state.disputed.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-md border border-amber-300 p-2 text-xs dark:border-amber-800">
          {state.answers.map((x, i) => (
            <li key={i}>
              <span className="font-medium">{x.name}</span> · {x.at.slice(0, 10)}:{" "}
              {state.disputed
                .map((k) => {
                  const d = TERRAIN.find((t) => t.key === k)!;
                  return `${d.name} ${x.terrain[k] ? d.steps[x.terrain[k] - 1].toLowerCase() : "none"}`;
                })
                .join("; ")}
              {x.note ? `. "${x.note}"` : ""}
            </li>
          ))}
        </ul>
      )}
      {form ? (
        <TerrainForm
          key={form}
          initial={form === "check" ? state?.mine ?? null : state?.terrain ?? null}
          withNote={form === "check"}
          onCancel={() => setForm(null)}
          onSave={(t, note) => checkTerrain(adventureId, t, note, form === "settle")}
          onSaved={() => {
            setForm(null);
            router.refresh();
          }}
        />
      ) : (
        (didIt || isAdmin) && (
          <div className="flex flex-wrap gap-2">
            {didIt && (
              <button type="button" onClick={() => setForm("check")} className={smallBtn}>
                {state?.mine ? "Update my check" : "Check the terrain"}
              </button>
            )}
            {isAdmin && (
              <button type="button" onClick={() => setForm("settle")} className={smallBtn}>
                Set as admin
              </button>
            )}
          </div>
        )
      )}
    </section>
  );
}

/** One choice per kind of terrain. "None" has to be picked, never assumed. */
export function TerrainRows({
  value,
  onChange,
}: {
  value: Partial<Terrain>;
  onChange: (v: Partial<Terrain>) => void;
}) {
  return TERRAIN.map((d) => (
    <label key={d.key} className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{d.name}</span>
      <select
        value={value[d.key] ?? ""}
        onChange={(e) =>
          onChange({
            ...value,
            [d.key]: e.target.value === "" ? undefined : (Number(e.target.value) as Terrain[typeof d.key]),
          })
        }
        className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm"
      >
        <option value="">Choose…</option>
        <option value="0">None</option>
        {d.steps.map((s, i) => (
          <option key={s} value={i + 1}>
            {s}
          </option>
        ))}
      </select>
    </label>
  ));
}

function TerrainForm({
  initial,
  withNote,
  onSave,
  onSaved,
  onCancel,
}: {
  initial: Terrain | null;
  withNote: boolean;
  onSave: (t: Terrain, note: string) => Promise<{ ok: true } | { error: string }>;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [t, setT] = useState<Partial<Terrain>>(initial ?? {});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const full = terrainSchema.safeParse(t);

  return (
    <div className="flex flex-col gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <TerrainRows value={t} onChange={setT} />
      {withNote && (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={2}
          placeholder="Anything the admin should know (optional)"
          aria-label="Note"
          className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm"
        />
      )}
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending || !full.success}
          onClick={() =>
            start(async () => {
              if (!full.success) return;
              const r = await onSave(full.data, note);
              if ("error" in r) setError(r.error);
              else onSaved();
            })
          }
          className={primaryBtn}
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onCancel} className={smallBtn}>
          Cancel
        </button>
      </div>
    </div>
  );
}
