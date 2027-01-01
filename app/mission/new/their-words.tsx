"use client";

// For a mission in their own words: what we took it for, and, when it has no end of its own
// ("learn Spanish"), what to get to first (user, Dec 31).

import { useState } from "react";

import type { MissionKind } from "@/lib/domain/mission";

import { choice, field } from "./styles";

const KINDS: Array<[MissionKind, string]> = [
  ["hike", "Hiking or walking"],
  ["run", "Running"],
  ["bike", "Biking"],
  ["swim", "Swimming"],
  ["triathlon", "A triathlon"],
  ["ski", "Cross-country skiing"],
  ["climb", "Climbing"],
  ["paddle", "Paddling"],
  ["downhill", "Skiing or snowboarding"],
  ["surf", "Surfing"],
  ["dive", "Diving"],
  ["skydive", "Skydiving"],
  ["strength", "Getting stronger"],
  ["fitness", "Getting fitter"],
  ["learn", "Learning something"],
  ["other", "Something else"],
];

/** A sentence when their words said it, a question only when they didn't. */
export function KindOf({ kind, onChange }: { kind: MissionKind; onChange: (k: MissionKind) => void }) {
  const [asking, setAsking] = useState(kind === "other");
  if (!asking)
    return (
      <p className="text-zinc-600 dark:text-zinc-400">
        We’ll plan your week for{" "}
        <span className="font-medium text-zinc-900 dark:text-zinc-50">{KINDS.find(([k]) => k === kind)![1].toLowerCase()}</span>.{" "}
        <button type="button" onClick={() => setAsking(true)} className="tap font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-50">
          Change
        </button>
      </p>
    );
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-medium">What’s it closest to?</span>
      <span className="text-sm text-zinc-600 dark:text-zinc-400">So the week we suggest fits.</span>
      <select value={kind} onChange={(e) => onChange(e.target.value as MissionKind)} className={field}>
        {KINDS.map(([k, name]) => (
          <option key={k} value={k}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** `value`: undefined = not answered yet, null = no finish line. */
export function FirstFinish({ offers, value, onChange }: { offers: string[]; value: string | null | undefined; onChange: (v: string | null) => void }) {
  const [own, setOwn] = useState(typeof value === "string" && !offers.includes(value));
  const pick = (v: string | null) => {
    setOwn(false);
    onChange(v);
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-3 text-xl font-semibold tracking-tight">What do you want to get to first?</legend>
      <div className="flex flex-col gap-2">
        {offers.map((o) => (
          <button key={o} type="button" aria-pressed={!own && value === o} onClick={() => pick(o)} className={choice(!own && value === o)}>
            {o}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={own}
          onClick={() => {
            setOwn(true);
            onChange("");
          }}
          className={choice(own)}
        >
          {offers.length > 0 ? "Something else" : "Something I can finish"}
        </button>
        {own && (
          <input
            type="text"
            autoFocus
            value={value ?? ""}
            maxLength={60}
            enterKeyHint="done"
            placeholder="What will you be able to do?"
            aria-label="What you want to get to first"
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={field}
          />
        )}
        <button type="button" aria-pressed={value === null} onClick={() => pick(null)} className={choice(value === null)}>
          No finish line, I’ll just keep at it
        </button>
      </div>
    </fieldset>
  );
}
