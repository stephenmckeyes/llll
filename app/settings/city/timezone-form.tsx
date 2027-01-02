"use client";

// The time zone, picked from a list instead of typed. The phone's own is one tap away
// when it differs, for someone who just moved.

import { useState, useSyncExternalStore, useTransition } from "react";

import { updateProfile } from "@/app/actions/profile";

const never = () => () => {};
function zones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
}
/** "America/Anchorage" as "Anchorage, America". */
const said = (z: string) => {
  const [area, ...rest] = z.replace(/_/g, " ").split("/");
  return rest.length ? `${rest.reverse().join(", ")}, ${area}` : area;
};

export function TimezoneForm({ initialTimezone }: { initialTimezone: string }) {
  const [zone, setZone] = useState(initialTimezone);
  const [note, setNote] = useState<{ error?: string; ok?: string }>({});
  const [saving, start] = useTransition();
  // Known only in the browser, so the server draws the list with just theirs in it.
  const all = useSyncExternalStore(never, () => zones().join("|"), () => "");
  const here = useSyncExternalStore(never, () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "", () => "");
  const list = [...new Set([zone, ...all.split("|").filter(Boolean)])].sort((a, b) => said(a).localeCompare(said(b)));

  function save(next: string) {
    const before = zone;
    setZone(next);
    setNote({});
    start(async () => {
      const form = new FormData();
      form.set("timezone", next);
      const r = await updateProfile(null, form);
      if (r && "error" in r) {
        setZone(before);
        setNote({ error: r.error });
      } else setNote({ ok: "Saved." });
    });
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Time zone</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        When your day starts and ends. It stays as it is while you travel.
      </p>
      <select
        value={zone}
        disabled={saving}
        onChange={(e) => save(e.target.value)}
        aria-label="Time zone"
        className="min-h-11 w-full rounded-md border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
      >
        {list.map((z) => (
          <option key={z} value={z}>
            {said(z)}
          </option>
        ))}
      </select>
      {here && here !== zone && (
        <button
          type="button"
          disabled={saving}
          onClick={() => save(here)}
          className="min-h-11 self-start text-sm font-medium underline underline-offset-2"
        >
          Use {said(here)}, where this device is set to
        </button>
      )}
      {note.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{note.error}</p>}
      {note.ok && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{note.ok}</p>}
    </section>
  );
}
