"use client";

// ---------------------------------------------------------------------------
// Completing (and reviewing) Form / Workout activities — migration 0092.
//
// - StructuredCompleteModal: loads the activity's current form / plan and
//   opens the right one; submitting logs ONE completion with the entry.
// - FormEntryModal: renders a user-defined form (also used to edit a past
//   submission).
// - WorkoutSessionModal: a guided session — sets × reps/seconds/weight,
//   tap ✓ per set, a rest countdown between sets (beep + vibrate at 0),
//   screen kept awake. Progress survives closing/reloading (localStorage,
//   per occurrence) until you finish.
// - LoggedEntries: what was logged on an occurrence (form answers / sets),
//   with Edit for form answers.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

import {
  completeInstanceWithEntry,
  getActivityEntrySchema,
  getInstanceEntries,
  updateCompletionEntry,
  type LoggedEntry,
} from "@/app/actions/entries";
import {
  LIMITS,
  cardioOf,
  formatAnswer,
  formatTarget,
  restAfter,
  newEntryId,
  planDistUnit,
  scaleBounds,
  summarizeWorkout,
  trimNum,
  type EntryKind,
  type FormAnswer,
  type FormAnswers,
  type FormField,
  type FormSchema,
  type WorkoutEntry,
  type WorkoutExercise,
  type WorkoutPlan,
  type WorkoutSetLog,
} from "@/lib/domain/entries";
import {
  BLANK_CARDIO,
  CARDIO_TYPES,
  cardioToDraft,
  isCardioType,
  draftTime,
  draftToCardio,
  formatCardio,
  type CardioDraft,
  type CardioType,
} from "@/lib/domain/cardio";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { showGains } from "@/lib/ui/gains";

import { CARDIO_NAME, CardioFields } from "./cardio-fields";

type Result = { ok: true } | { error: string };

const primaryBtn =
  "min-h-11 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const secondaryBtn =
  "min-h-11 rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";
const fieldInput =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function chip(active: boolean) {
  return `min-h-10 min-w-10 touch-manipulation rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
    active
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
  }`;
}

function Sheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useBodyScrollLock();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-t-xl bg-white shadow-xl sm:rounded-xl dark:bg-zinc-950">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{title}</h2>
            {subtitle && <p className="text-xs text-zinc-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">{footer}</div>
        )}
      </div>
    </div>
  );
}

// ---- Completing ------------------------------------------------------------

export function StructuredCompleteModal({
  instanceId,
  activityId,
  activityName,
  onClose,
  onCompleted,
}: {
  instanceId: string;
  activityId: string;
  activityName: string;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [loaded, setLoaded] = useState<
    { kind: EntryKind; schema: FormSchema | WorkoutPlan } | null | undefined
  >(undefined);

  useEffect(() => {
    let cancelled = false;
    void getActivityEntrySchema(activityId, instanceId).then((r) => {
      if (!cancelled) setLoaded(r);
    });
    return () => {
      cancelled = true;
    };
  }, [activityId, instanceId]);

  if (loaded === undefined) {
    return (
      <Sheet title={activityName} onClose={onClose}>
        <div className="h-24 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />
      </Sheet>
    );
  }
  if (loaded === null) {
    return (
      <Sheet title={activityName} onClose={onClose}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This activity no longer has a form or workout. Close this and tap
          Complete again.
        </p>
      </Sheet>
    );
  }
  if (loaded.kind === "form") {
    return (
      <FormEntryModal
        title={activityName}
        schema={loaded.schema as FormSchema}
        submitLabel="Complete"
        onClose={onClose}
        onSubmit={async (answers) => {
          const r = await completeInstanceWithEntry(instanceId, { answers });
          if ("ok" in r) onCompleted();
          return r;
        }}
      />
    );
  }
  return (
    <WorkoutSessionModal
      instanceId={instanceId}
      title={activityName}
      plan={loaded.schema as WorkoutPlan}
      onClose={onClose}
      onFinish={async (log) => {
        const r = await completeInstanceWithEntry(instanceId, log);
        if ("ok" in r) {
          onCompleted();
          showGains(r.completionId);
        }
        return r;
      }}
    />
  );
}

// ---- Form ------------------------------------------------------------------

function emptyAnswer(f: FormField): FormAnswer {
  return f.type === "multi_select" ? [] : null;
}

export function FormEntryModal({
  title,
  schema,
  initialAnswers,
  submitLabel,
  onClose,
  onSubmit,
}: {
  title: string;
  schema: FormSchema;
  initialAnswers?: FormAnswers;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (answers: FormAnswers) => Promise<Result>;
}) {
  const [answers, setAnswers] = useState<FormAnswers>(() => {
    const a: FormAnswers = {};
    for (const f of schema.fields) a[f.id] = initialAnswers?.[f.id] ?? emptyAnswer(f);
    return a;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (id: string, v: FormAnswer) => setAnswers((a) => ({ ...a, [id]: v }));

  async function submit() {
    setError(null);
    for (const f of schema.fields) {
      const v = answers[f.id];
      const empty = v === null || v === "" || (Array.isArray(v) && v.length === 0);
      if (f.required && empty) {
        setError(`“${f.label}” is required.`);
        return;
      }
    }
    setSaving(true);
    try {
      const r = await onSubmit(answers);
      if ("error" in r) setError(r.error);
    } catch {
      setError("Couldn't save — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={secondaryBtn}>
              Cancel
            </button>
            <button type="button" onClick={() => void submit()} disabled={saving} className={primaryBtn}>
              {saving ? "Saving…" : submitLabel}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {schema.fields.map((f) => (
          <FieldInput key={f.id} field={f} value={answers[f.id] ?? null} onChange={(v) => set(f.id, v)} />
        ))}
      </div>
    </Sheet>
  );
}

function FieldInput({
  field: f,
  value,
  onChange,
}: {
  field: FormField;
  value: FormAnswer;
  onChange: (v: FormAnswer) => void;
}) {
  const id = `entry-${f.id}`;
  let control: React.ReactNode;
  switch (f.type) {
    case "short_text":
      control = (
        <input id={id} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} maxLength={2000} className={fieldInput} />
      );
      break;
    case "long_text":
      control = (
        <textarea id={id} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={2000} className={fieldInput} />
      );
      break;
    case "number":
      control = (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            value={typeof value === "number" ? String(value) : typeof value === "string" ? value : ""}
            min={f.min}
            max={f.max}
            step="any"
            onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
            className={`${fieldInput} max-w-[10rem]`}
          />
          {f.unit && <span className="text-sm text-zinc-500">{f.unit}</span>}
        </div>
      );
      break;
    case "scale": {
      const { min, max } = scaleBounds(f);
      const nums = Array.from({ length: max - min + 1 }, (_, i) => min + i);
      control = (
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-labelledby={`${id}-label`}>
          {nums.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(value === n ? null : n)} className={chip(value === n)}>
              {n}
            </button>
          ))}
        </div>
      );
      break;
    }
    case "single_select":
      control = (
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-labelledby={`${id}-label`}>
          {(f.options ?? []).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(value === o ? null : o)} className={chip(value === o)}>
              {o}
            </button>
          ))}
        </div>
      );
      break;
    case "multi_select": {
      const arr = Array.isArray(value) ? value : [];
      control = (
        <div className="flex flex-wrap gap-1" role="group" aria-labelledby={`${id}-label`}>
          {(f.options ?? []).map((o) => {
            const on = arr.includes(o);
            return (
              <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? arr.filter((x) => x !== o) : [...arr, o])} className={chip(on)}>
                {o}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case "yes_no":
      control = (
        <div className="flex gap-1" role="radiogroup" aria-labelledby={`${id}-label`}>
          <button type="button" role="radio" aria-checked={value === true} onClick={() => onChange(value === true ? null : true)} className={chip(value === true)}>
            Yes
          </button>
          <button type="button" role="radio" aria-checked={value === false} onClick={() => onChange(value === false ? null : false)} className={chip(value === false)}>
            No
          </button>
        </div>
      );
      break;
    case "date":
      control = <input id={id} type="date" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || null)} className={`${fieldInput} max-w-[12rem]`} />;
      break;
    case "time":
      control = <input id={id} type="time" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || null)} className={`${fieldInput} max-w-[10rem]`} />;
      break;
    case "duration": {
      // Stored as whole minutes; entered as hours + minutes.
      const total = typeof value === "number" ? value : null;
      const h = total === null ? "" : String(Math.floor(total / 60));
      const m = total === null ? "" : String(total % 60);
      const set = (hs: string, ms: string) => {
        if (hs.trim() === "" && ms.trim() === "") return onChange(null);
        const hn = Math.max(0, Math.floor(Number(hs) || 0));
        const mn = Math.max(0, Math.floor(Number(ms) || 0));
        onChange(hn * 60 + mn);
      };
      control = (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            value={h}
            onChange={(e) => set(e.target.value, m)}
            aria-label={`${f.label} hours`}
            className={`${fieldInput} w-20`}
          />
          <span className="text-sm text-zinc-500">h</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            value={m}
            onChange={(e) => set(h, e.target.value)}
            aria-label={`${f.label} minutes`}
            className={`${fieldInput} w-20`}
          />
          <span className="text-sm text-zinc-500">min</span>
        </div>
      );
      break;
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
        {f.label}
        {f.required && <span className="text-red-600"> *</span>}
      </label>
      {f.help && <p className="-mt-1 text-xs text-zinc-500">{f.help}</p>}
      {control}
    </div>
  );
}

// ---- Workout ---------------------------------------------------------------

type SetDraft = {
  value: string;
  weight: string;
  done: boolean;
  at?: string;
  /** Runs and hikes. */
  cardio?: CardioDraft;
};
type Session = {
  startedAt: string;
  sets: Record<string, SetDraft[]>;
  /** Exercises added during this session (not saved to the activity's plan). */
  extras: WorkoutExercise[];
  restEndsAt: number | null;
  restTotal: number;
};

const sessionKey = (instanceId: string) => `mission-workout-session:${instanceId}`;

function freshSession(plan: WorkoutPlan): Session {
  const sets: Record<string, SetDraft[]> = {};
  for (const e of plan.exercises) {
    sets[e.id] = Array.from({ length: e.sets }, () => ({
      value: e.target === null ? "" : String(e.target),
      weight: e.weight === null ? "" : trimNum(e.weight),
      done: false,
      ...(e.type ? { cardio: cardioToDraft(e, planDistUnit(plan), plan.unit, e.type, e.distIn) } : {}),
    }));
  }
  return { startedAt: new Date().toISOString(), sets, extras: [], restEndsAt: null, restTotal: 0 };
}

function loadSession(instanceId: string, plan: WorkoutPlan): Session {
  try {
    const raw = window.localStorage.getItem(sessionKey(instanceId));
    if (raw) {
      const s = JSON.parse(raw) as Session;
      const fresh = Date.now() - Date.parse(s.startedAt) < 24 * 3600 * 1000;
      if (fresh && s.sets && typeof s.sets === "object") {
        // Keep progress, but follow the plan's current exercise list.
        const base = freshSession(plan);
        for (const e of plan.exercises) if (Array.isArray(s.sets[e.id])) base.sets[e.id] = s.sets[e.id];
        const extras = Array.isArray(s.extras) ? s.extras : [];
        for (const e of extras) base.sets[e.id] = Array.isArray(s.sets[e.id]) ? s.sets[e.id] : [];
        return { ...base, extras, startedAt: s.startedAt, restEndsAt: s.restEndsAt ?? null, restTotal: s.restTotal ?? 0 };
      }
    }
  } catch {}
  return freshSession(plan);
}

function mmss(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m % 60).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function WorkoutSessionModal({
  instanceId,
  title,
  plan,
  onClose,
  onFinish,
}: {
  instanceId: string;
  title: string;
  plan: WorkoutPlan;
  onClose: () => void;
  onFinish: (log: {
    sets: WorkoutSetLog[];
    startedAt: string;
    finishedAt: string;
    extras: WorkoutExercise[];
  }) => Promise<Result>;
}) {
  useBodyScrollLock();
  const [session, setSession] = useState<Session>(() => freshSession(plan));
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [restDone, setRestDone] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const [addingExercise, setAddingExercise] = useState(false);
  const [extraName, setExtraName] = useState("");
  const [extraMeasure, setExtraMeasure] = useState<"reps" | "seconds" | CardioType>("reps");

  // Restore saved progress after mount (localStorage is client-only).
  useEffect(() => {
    const t = setTimeout(() => {
      setSession(loadSession(instanceId, plan));
      setHydrated(true);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(sessionKey(instanceId), JSON.stringify(session));
    } catch {}
  }, [session, hydrated, instanceId]);

  // One ticking clock drives the elapsed time + rest countdown. Times are
  // computed from timestamps, so they stay right after backgrounding.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  // Keep the screen awake during the session (where supported).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    const acquire = () => {
      if (!nav.wakeLock || document.visibilityState !== "visible") return;
      nav.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, []);

  const restLeft = session.restEndsAt ? (session.restEndsAt - now) / 1000 : 0;

  // Rest over → beep + buzz once, then show a short "Go" state.
  useEffect(() => {
    if (!session.restEndsAt || restLeft > 0) return;
    const t = setTimeout(() => {
      setSession((s) => ({ ...s, restEndsAt: null }));
      setRestDone(true);
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {}
      const ctx = audioRef.current;
      if (ctx) {
        for (const at of [0, 0.25]) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.frequency.value = 880;
          g.gain.value = 0.15;
          o.connect(g).connect(ctx.destination);
          o.start(ctx.currentTime + at);
          o.stop(ctx.currentTime + at + 0.15);
        }
      }
    }, 0);
    return () => clearTimeout(t);
  }, [restLeft, session.restEndsAt]);

  useEffect(() => {
    if (!restDone) return;
    const t = setTimeout(() => setRestDone(false), 4000);
    return () => clearTimeout(t);
  }, [restDone]);

  function ensureAudio() {
    // Created on a tap so browsers allow it to play later.
    try {
      if (!audioRef.current) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) audioRef.current = new AC();
      }
      void audioRef.current?.resume();
    } catch {}
  }

  const exercises = [...plan.exercises, ...session.extras];
  const allSets = exercises.flatMap((e) => session.sets[e.id] ?? []);
  const doneCount = allSets.filter((s) => s.done).length;
  // With one thing to do, finishing is doing it: no need to tick it first.
  const single = allSets.length === 1;

  function patchSet(exId: string, i: number, p: Partial<SetDraft>) {
    setSession((s) => ({
      ...s,
      sets: { ...s.sets, [exId]: (s.sets[exId] ?? []).map((d, idx) => (idx === i ? { ...d, ...p } : d)) },
    }));
  }

  function toggleDone(exId: string, i: number, restSec: number) {
    ensureAudio();
    setRestDone(false);
    setSession((s) => {
      const list = s.sets[exId] ?? [];
      const wasDone = list[i]?.done ?? false;
      const sets = {
        ...s.sets,
        [exId]: list.map((d, idx) => (idx === i ? { ...d, done: !wasDone, at: !wasDone ? new Date().toISOString() : undefined } : d)),
      };
      const remaining = Object.values(sets).some((arr) => arr.some((d) => !d.done));
      const startRest = !wasDone && restSec > 0 && remaining;
      return {
        ...s,
        sets,
        restEndsAt: startRest ? Date.now() + restSec * 1000 : wasDone ? s.restEndsAt : null,
        restTotal: startRest ? restSec : s.restTotal,
      };
    });
  }

  function addSet(exId: string) {
    setSession((s) => {
      const list = s.sets[exId] ?? [];
      const last = list[list.length - 1];
      return {
        ...s,
        sets: { ...s.sets, [exId]: [
            ...list,
            {
              value: last?.value ?? "",
              weight: last?.weight ?? "",
              done: false,
              ...(last?.cardio ? { cardio: { ...last.cardio, h: "", m: "", s: "" } } : {}),
            },
          ] },
      };
    });
  }

  function addExercise() {
    const cardio = isCardioType(extraMeasure) ? extraMeasure : null;
    const name = extraName.trim() || (cardio ? CARDIO_NAME[cardio] : "");
    if (!name) return;
    const id = newEntryId("x");
    if (cardio) {
      setSession((s) => ({
        ...s,
        extras: [
          ...s.extras,
          { id, name, sets: 1, target: null, measure: "reps", weight: null, restSec: 0, type: cardio },
        ],
        sets: { ...s.sets, [id]: [{ value: "", weight: "", done: false, cardio: BLANK_CARDIO }] },
      }));
      setExtraName("");
      setAddingExercise(false);
      return;
    }
    const restSec = exercises[exercises.length - 1]?.restSec ?? 60;
    setSession((s) => ({
      ...s,
      extras: [...s.extras, { id, name, sets: 3, target: null, measure: extraMeasure === "seconds" ? "seconds" : "reps", weight: null, restSec }],
      sets: { ...s.sets, [id]: Array.from({ length: 3 }, () => ({ value: "", weight: "", done: false })) },
    }));
    setExtraName("");
    setAddingExercise(false);
  }

  function removeExtra(e: WorkoutExercise) {
    if ((session.sets[e.id] ?? []).some((d) => d.done) && !window.confirm(`Remove ${e.name} and its sets?`)) return;
    setSession((s) => {
      const sets = { ...s.sets };
      delete sets[e.id];
      return { ...s, extras: s.extras.filter((x) => x.id !== e.id), sets };
    });
  }

  function adjustRest(delta: number) {
    setSession((s) =>
      s.restEndsAt ? { ...s, restEndsAt: Math.max(Date.now(), s.restEndsAt + delta * 1000) } : s
    );
  }

  async function finish() {
    if (doneCount === 0 && !single && !window.confirm("Nothing is checked off yet. Finish anyway?")) return;
    // A planned 30 minutes can be done without knowing how far it was.
    const nothing = exercises.find(
      (e) =>
        e.type &&
        (session.sets[e.id] ?? []).some((d) => {
          if (!d.done && !single) return false;
          const c = draftToCardio(d.cardio ?? BLANK_CARDIO, planDistUnit(plan), plan.unit, e.type, e.distIn);
          return c.distanceM === null && (c.timeSec === null || !e.timeSec);
        })
    );
    if (nothing) {
      setError(`Add a distance for ${nothing.name}.`);
      return;
    }
    setError(null);
    setSaving(true);
    const sets: WorkoutSetLog[] = [];
    for (const e of exercises) {
      (session.sets[e.id] ?? []).map((d) => (single ? { ...d, done: true } : d)).forEach((d, i) => {
        if (e.type) {
          const c = draftToCardio(d.cardio ?? BLANK_CARDIO, planDistUnit(plan), plan.unit, e.type, e.distIn);
          sets.push({
            exerciseId: e.id,
            set: i + 1,
            value: null,
            weight: null,
            done: d.done && (c.distanceM !== null || c.timeSec !== null),
            ...(d.at ? { at: d.at } : {}),
            ...c,
          });
          return;
        }
        const value = d.value.trim() === "" ? null : Math.max(0, Math.round(Number(d.value)));
        const weight = d.weight.trim() === "" ? null : Math.max(0, Number(d.weight));
        sets.push({
          exerciseId: e.id,
          set: i + 1,
          value: Number.isFinite(value) ? value : null,
          weight: Number.isFinite(weight) ? weight : null,
          done: d.done,
          ...(d.at ? { at: d.at } : {}),
        });
      });
    }
    try {
      const r = await onFinish({ sets, startedAt: session.startedAt, finishedAt: new Date().toISOString(), extras: session.extras });
      if ("error" in r) setError(r.error);
      else {
        try {
          window.localStorage.removeItem(sessionKey(instanceId));
        } catch {}
      }
    } catch {
      setError("Couldn't save — your progress is kept; try again.");
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    if (!window.confirm("Discard this session's progress?")) return;
    try {
      window.localStorage.removeItem(sessionKey(instanceId));
    } catch {}
    onClose();
  }

  const elapsed = (now - Date.parse(session.startedAt)) / 1000;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-white dark:bg-zinc-950" role="dialog" aria-modal="true" aria-label={`${title} workout`}>
      <header className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{title}</h2>
          <p className="text-xs tabular-nums text-zinc-500">
            {mmss(elapsed)} · {doneCount}/{allSets.length} {exercises.some((e) => e.type) ? "done" : "sets"}
          </p>
        </div>
        <button type="button" onClick={onClose} className="min-h-10 rounded-md px-3 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900" title="Your progress is kept until you finish">
          Close
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div className="mx-auto flex max-w-md flex-col gap-4">
          {exercises.map((e, at) => {
            const rest = restAfter(exercises, at);
            const isExtra = session.extras.some((x) => x.id === e.id);
            const list = session.sets[e.id] ?? [];
            return (
              <section
                key={e.id}
                className={`flex flex-col gap-1.5 ${
                  e.withNext || exercises[at - 1]?.withNext ? "border-l-4 border-emerald-600 pl-3 dark:border-emerald-500" : ""
                } ${exercises[at - 1]?.withNext ? "-mt-4 pt-4" : ""}`}
              >
                {e.withNext && !exercises[at - 1]?.withNext && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Superset: a set of each, then rest</p>
                )}
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{e.name}</h3>
                  {isExtra ? (
                    <button
                      type="button"
                      onClick={() => removeExtra(e)}
                      className="shrink-0 px-2 py-1 text-xs text-zinc-500 underline-offset-2 hover:underline"
                    >
                      Remove
                    </button>
                  ) : (
                    <span className="shrink-0 text-xs text-zinc-500">{formatTarget(e, plan.unit, planDistUnit(plan))}</span>
                  )}
                </div>
                {list.map((d, i) => e.type ? (
                  <div
                    key={i}
                    className={`flex items-end gap-2 rounded-md border px-2 py-2 ${
                      d.done
                        ? "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
                        : "border-zinc-200 dark:border-zinc-800"
                    }`}
                  >
                    <CardioFields
                      type={e.type}
                      value={d.cardio ?? BLANK_CARDIO}
                      distUnit={planDistUnit(plan)}
                      weightUnit={plan.unit}
                      distIn={e.distIn}
                      onChange={(cardio) =>
                        patchSet(e.id, i, {
                          cardio,
                          // Typing in a time means it's done; ✓ still undoes it.
                          ...(!d.done && !e.timeSec && !draftTime(d.cardio ?? BLANK_CARDIO) && draftTime(cardio)
                            ? { done: true, at: new Date().toISOString() }
                            : {}),
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => toggleDone(e.id, i, rest)}
                      aria-pressed={d.done}
                      aria-label={d.done ? `Undo ${e.name}` : `${e.name} done`}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-lg font-semibold transition-colors ${
                        d.done
                          ? "bg-emerald-600 text-white hover:bg-emerald-500"
                          : "border border-zinc-300 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                      }`}
                    >
                      ✓
                    </button>
                  </div>
                ) : (
                  <div
                    key={i}
                    className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${
                      d.done
                        ? "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
                        : "border-zinc-200 dark:border-zinc-800"
                    }`}
                  >
                    <span className="w-6 text-center text-xs font-medium text-zinc-500">{i + 1}</span>
                    <input
                      value={d.value}
                      onChange={(ev) => patchSet(e.id, i, { value: ev.target.value })}
                      inputMode="numeric"
                      aria-label={`Set ${i + 1} ${e.measure === "seconds" ? "seconds" : "reps"}`}
                      className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-center text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <span className="text-xs text-zinc-500">{e.measure === "seconds" ? "sec" : "reps"}</span>
                    <input
                      value={d.weight}
                      onChange={(ev) => patchSet(e.id, i, { weight: ev.target.value })}
                      inputMode="decimal"
                      placeholder="—"
                      aria-label={`Set ${i + 1} weight`}
                      className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-center text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <span className="text-xs text-zinc-500">{plan.unit}</span>
                    <span className="flex-1" />
                    <button
                      type="button"
                      onClick={() => toggleDone(e.id, i, rest)}
                      aria-pressed={d.done}
                      aria-label={d.done ? `Undo set ${i + 1}` : `Set ${i + 1} done`}
                      className={`flex h-11 w-11 items-center justify-center rounded-md text-lg font-semibold transition-colors ${
                        d.done
                          ? "bg-emerald-600 text-white hover:bg-emerald-500"
                          : "border border-zinc-300 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                      }`}
                    >
                      ✓
                    </button>
                  </div>
                ))}
                {list.length < 40 && e.type !== "hike" && (
                  <button type="button" onClick={() => addSet(e.id)} className="self-start rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
                    {e.type ? "+ Repeat" : "+ Set"}
                  </button>
                )}
              </section>
            );
          })}
          {addingExercise ? (
            <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
              <input
                value={extraName}
                onChange={(ev) => setExtraName(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") addExercise();
                }}
                maxLength={LIMITS.exerciseName}
                placeholder="Exercise name"
                aria-label="Exercise name"
                autoFocus
                className={fieldInput}
              />
              <div className="grid grid-cols-4 gap-1.5">
                {(["reps", "seconds", ...CARDIO_TYPES] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={extraMeasure === m}
                    onClick={() => setExtraMeasure(m)}
                    className={`min-h-10 rounded-md border text-sm font-medium ${
                      extraMeasure === m
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                        : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    }`}
                  >
                    {m === "reps" ? "Reps" : m === "seconds" ? "Seconds" : CARDIO_NAME[m]}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setAddingExercise(false)} className={secondaryBtn}>
                  Cancel
                </button>
                <button type="button" onClick={addExercise} disabled={!extraName.trim() && !isCardioType(extraMeasure)} className={`${primaryBtn} flex-1`}>
                  Add
                </button>
              </div>
            </div>
          ) : (
            exercises.length < LIMITS.exercises && (
              <button
                type="button"
                onClick={() => setAddingExercise(true)}
                className="min-h-11 rounded-md border border-dashed border-zinc-300 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                + Exercise
              </button>
            )
          )}
        </div>
      </div>

      <footer className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="mx-auto flex max-w-md flex-col gap-2">
          {session.restEndsAt && restLeft > 0 ? (
            <div className="flex items-center gap-2 rounded-md bg-zinc-900 px-3 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900" role="timer" aria-live="off">
              <span className="text-xs font-medium opacity-70">Rest</span>
              <span className="text-2xl font-semibold tabular-nums">{mmss(Math.ceil(restLeft))}</span>
              <span className="flex-1" />
              <button type="button" onClick={() => adjustRest(-15)} className="min-h-10 rounded px-2 text-sm font-medium hover:bg-white/10 dark:hover:bg-black/10">
                −15
              </button>
              <button type="button" onClick={() => adjustRest(15)} className="min-h-10 rounded px-2 text-sm font-medium hover:bg-white/10 dark:hover:bg-black/10">
                +15
              </button>
              <button type="button" onClick={() => setSession((s) => ({ ...s, restEndsAt: null }))} className="min-h-10 rounded px-2 text-sm font-medium hover:bg-white/10 dark:hover:bg-black/10">
                Skip
              </button>
            </div>
          ) : restDone ? (
            <p className="rounded-md bg-emerald-600 px-3 py-2 text-center text-sm font-semibold text-white" role="status">
              Rest over — next set!
            </p>
          ) : null}
          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={discard} className={secondaryBtn}>
              Discard
            </button>
            <button type="button" onClick={() => void finish()} disabled={saving} className={`${primaryBtn} flex-1`}>
              {saving ? "Saving…" : single ? "Done" : "Finish workout"}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

// ---- Reviewing ---------------------------------------------------------------

export function EntryDetails({ logged }: { logged: LoggedEntry }) {
  const { entry } = logged;
  if (entry.kind === "form") {
    return (
      <dl className="flex flex-col gap-1.5 text-sm">
        {entry.schema.fields.map((f) => (
          <div key={f.id} className="flex flex-col">
            <dt className="text-xs text-zinc-500">{f.label}</dt>
            <dd className="whitespace-pre-wrap">{formatAnswer(f, entry.answers[f.id])}</dd>
          </div>
        ))}
      </dl>
    );
  }
  const rows = summarizeWorkout(entry);
  // A run or hike typed in afterwards has its own time; how long this screen
  // was open would only confuse.
  const dur =
    entry.startedAt && entry.finishedAt && !entry.sets.some((s) => s.done && s.timeSec)
      ? (Date.parse(entry.finishedAt) - Date.parse(entry.startedAt)) / 1000
      : null;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      {dur !== null && dur > 0 && <p className="text-xs text-zinc-500">Duration {mmss(dur)}</p>}
      {rows.map(({ exercise, setsDone }) => {
        const done = entry.sets.filter((s) => s.exerciseId === exercise.id && s.done);
        return (
          <div key={exercise.id} className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{exercise.name}</span>
            <span className="text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
              {setsDone === 0
                ? "—"
                : exercise.type
                  ? done
                      .map((s) => formatCardio(cardioOf(s), planDistUnit(entry.plan), entry.plan.unit, exercise.type, exercise.distIn))
                      .join(", ")
                  : done
                    .map((s) =>
                      [
                        s.value !== null ? `${s.value}${exercise.measure === "seconds" ? "s" : ""}` : "",
                        s.weight !== null ? `@${trimNum(s.weight)}` : "",
                      ]
                        .filter(Boolean)
                        .join(" ")
                    )
                    .join(" · ") + (done.some((s) => s.weight !== null) ? ` ${entry.plan.unit}` : "")}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** What was logged on one occurrence, with Edit for form answers. */
export function LoggedEntries({ instanceId, activityName }: { instanceId: string; activityName: string }) {
  const [entries, setEntries] = useState<LoggedEntry[] | null>(null);
  const [editing, setEditing] = useState<LoggedEntry | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getInstanceEntries(instanceId).then((r) => {
      if (!cancelled) setEntries(r);
    });
    return () => {
      cancelled = true;
    };
  }, [instanceId]);

  if (entries === null) {
    return <div className="h-10 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />;
  }
  if (entries.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      {entries.map((e) => (
        <div key={e.completionId} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">
              {e.entry.kind === "form" ? "📋 Form" : "🏋 Workout"} ·{" "}
              {new Date(e.occurredAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            </span>
            <button type="button" onClick={() => setEditing(e)} className="rounded px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900">
              Edit
            </button>
          </div>
          <EntryDetails logged={e} />
        </div>
      ))}
      {editing && editing.entry.kind === "workout" && (
        <WorkoutEditModal
          title={activityName}
          entry={editing.entry}
          onClose={() => setEditing(null)}
          onSubmit={async (sets) => {
            const r = await updateCompletionEntry(editing.completionId, { sets });
            if ("ok" in r) {
              setEntries((list) =>
                (list ?? []).map((x) =>
                  x.completionId === editing.completionId && x.entry.kind === "workout"
                    ? { ...x, entry: { ...x.entry, sets } }
                    : x
                )
              );
              setEditing(null);
            }
            return r;
          }}
        />
      )}
      {editing && editing.entry.kind === "form" && (
        <FormEntryModal
          title={activityName}
          schema={editing.entry.schema}
          initialAnswers={editing.entry.answers}
          submitLabel="Save"
          onClose={() => setEditing(null)}
          onSubmit={async (answers) => {
            const r = await updateCompletionEntry(editing.completionId, answers);
            if ("ok" in r) {
              setEntries((list) =>
                (list ?? []).map((x) =>
                  x.completionId === editing.completionId && x.entry.kind === "form"
                    ? { ...x, entry: { ...x.entry, answers } }
                    : x
                )
              );
              setEditing(null);
            }
            return r;
          }}
        />
      )}
    </div>
  );
}

// ---- Editing a past workout ----------------------------------------------------

/** Fix a logged session: each exercise's sets (reps / seconds, weight, done).
 *  Validated server-side against the plan snapshot the session was logged
 *  with. */
function WorkoutEditModal({
  title,
  entry,
  onClose,
  onSubmit,
}: {
  title: string;
  entry: WorkoutEntry;
  onClose: () => void;
  onSubmit: (sets: WorkoutSetLog[]) => Promise<Result>;
}) {
  type Row = SetDraft;
  const [rows, setRows] = useState<Record<string, Row[]>>(() => {
    const out: Record<string, Row[]> = {};
    for (const e of entry.plan.exercises) {
      out[e.id] = entry.sets
        .filter((x) => x.exerciseId === e.id)
        .sort((a, b) => a.set - b.set)
        .map((x) => ({
          value: x.value === null ? "" : String(x.value),
          weight: x.weight === null ? "" : trimNum(x.weight),
          done: x.done,
          ...(x.at ? { at: x.at } : {}),
          ...(e.type ? { cardio: cardioToDraft(x, planDistUnit(entry.plan), entry.plan.unit, e.type, e.distIn) } : {}),
        }));
    }
    return out;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const patch = (exId: string, i: number, p: Partial<Row>) =>
    setRows((r) => ({ ...r, [exId]: (r[exId] ?? []).map((d, idx) => (idx === i ? { ...d, ...p } : d)) }));

  async function save() {
    setError(null);
    setSaving(true);
    const sets: WorkoutSetLog[] = [];
    for (const e of entry.plan.exercises) {
      (rows[e.id] ?? []).forEach((d, i) => {
        if (e.type) {
          const c = draftToCardio(d.cardio ?? BLANK_CARDIO, planDistUnit(entry.plan), entry.plan.unit, e.type, e.distIn);
          sets.push({
            exerciseId: e.id,
            set: i + 1,
            value: null,
            weight: null,
            done: d.done && (c.distanceM !== null || c.timeSec !== null),
            ...(d.at ? { at: d.at } : {}),
            ...c,
          });
          return;
        }
        const value = d.value.trim() === "" ? null : Math.max(0, Math.round(Number(d.value)));
        const weight = d.weight.trim() === "" ? null : Math.max(0, Number(d.weight));
        sets.push({
          exerciseId: e.id,
          set: i + 1,
          value: Number.isFinite(value) ? value : null,
          weight: Number.isFinite(weight) ? weight : null,
          done: d.done,
          ...(d.at ? { at: d.at } : {}),
        });
      });
    }
    try {
      const r = await onSubmit(sets);
      if ("error" in r) setError(r.error);
    } catch {
      setError("Couldn't save — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const cell =
    "w-16 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-center text-sm dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <Sheet
      title={title}
      subtitle="Edit logged sets"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={secondaryBtn}>
              Cancel
            </button>
            <button type="button" onClick={() => void save()} disabled={saving} className={primaryBtn}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {entry.plan.exercises.map((e) => (
          <section key={e.id} className="flex flex-col gap-1.5">
            <h3 className="font-semibold">{e.name}</h3>
            {(rows[e.id] ?? []).map((d, i) => e.type ? (
              <CardioFields
                key={i}
                type={e.type}
                value={d.cardio ?? BLANK_CARDIO}
                distUnit={planDistUnit(entry.plan)}
                weightUnit={entry.plan.unit}
                distIn={e.distIn}
                onChange={(cardio) => patch(e.id, i, { cardio, done: true })}
              />
            ) : (
              <div key={i} className="flex items-center gap-2">
                <span className="w-5 text-center text-xs text-zinc-500">{i + 1}</span>
                <input
                  value={d.value}
                  onChange={(ev) => patch(e.id, i, { value: ev.target.value })}
                  inputMode="numeric"
                  aria-label={`${e.name} set ${i + 1} ${e.measure === "seconds" ? "seconds" : "reps"}`}
                  className={cell}
                />
                <span className="text-xs text-zinc-500">{e.measure === "seconds" ? "sec" : "reps"}</span>
                <input
                  value={d.weight}
                  onChange={(ev) => patch(e.id, i, { weight: ev.target.value })}
                  inputMode="decimal"
                  placeholder="—"
                  aria-label={`${e.name} set ${i + 1} weight`}
                  className={cell}
                />
                <span className="text-xs text-zinc-500">{entry.plan.unit}</span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => patch(e.id, i, { done: !d.done })}
                  aria-pressed={d.done}
                  aria-label={`${e.name} set ${i + 1} ${d.done ? "done" : "not done"}`}
                  className={`flex h-10 w-10 items-center justify-center rounded-md text-base font-semibold ${
                    d.done
                      ? "bg-emerald-600 text-white hover:bg-emerald-500"
                      : "border border-zinc-300 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  }`}
                >
                  ✓
                </button>
              </div>
            ))}
            {(rows[e.id] ?? []).length < 40 && e.type !== "hike" && (
              <button
                type="button"
                onClick={() =>
                  setRows((r) => {
                    const list = r[e.id] ?? [];
                    const last = list[list.length - 1];
                    return {
                      ...r,
                      [e.id]: [
                        ...list,
                        {
                          value: last?.value ?? "",
                          weight: last?.weight ?? "",
                          done: true,
                          ...(e.type ? { cardio: BLANK_CARDIO } : {}),
                        },
                      ],
                    };
                  })
                }
                className="self-start rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                {e.type ? "+ Repeat" : "+ Set"}
              </button>
            )}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
