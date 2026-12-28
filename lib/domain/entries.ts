// ---------------------------------------------------------------------------
// Structured completions (migration 0092): Form-type and Workout activities.
//
// - activities.entry_kind  'form' | 'workout' | null (null = one-tap Complete)
// - activities.entry_schema the form's fields / the workout plan
// - completions.entry      what was logged, WITH a snapshot of the schema or
//                          plan used, so later edits never break history
//
// Field + exercise ids are generated once in the builder and kept across
// edits, so answers from different schema versions still line up (charts
// join on the id). Everything here is pure + shared by client and server;
// the server re-validates every write with these same parsers.
// ---------------------------------------------------------------------------

import { z } from "zod";

import {
  CARDIO_LIMITS,
  CARDIO_TYPES,
  formatCardio,
  toDist,
  type Cardio,
  type DistUnit,
} from "./cardio";

export type EntryKind = "form" | "workout";

export function isEntryKind(v: unknown): v is EntryKind {
  return v === "form" || v === "workout";
}

// ---- Form ------------------------------------------------------------------

export const FORM_FIELD_TYPES = [
  "short_text",
  "long_text",
  "number",
  "scale",
  "single_select",
  "multi_select",
  "yes_no",
  "date",
  "time",
  "duration",
] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const FORM_FIELD_TYPE_LABEL: Record<FormFieldType, string> = {
  short_text: "Short text",
  long_text: "Long text",
  number: "Number",
  scale: "Scale",
  single_select: "Pick one",
  multi_select: "Pick several",
  yes_no: "Yes / No",
  date: "Date",
  time: "Time",
  duration: "Duration",
};

export const LIMITS = {
  fields: 30,
  label: 120,
  help: 200,
  options: 20,
  option: 60,
  unit: 12,
  text: 2000,
  exercises: 30,
  exerciseName: 80,
  sets: 20,
};

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const finite = z.number().refine((n) => Number.isFinite(n));

const formFieldSchema = z.object({
  id: idSchema,
  type: z.enum(FORM_FIELD_TYPES),
  label: z.string().trim().min(1, "Every field needs a label.").max(LIMITS.label),
  required: z.boolean(),
  help: z.string().trim().max(LIMITS.help).optional(),
  unit: z.string().trim().max(LIMITS.unit).optional(),
  min: finite.optional(),
  max: finite.optional(),
  options: z
    .array(z.string().trim().min(1).max(LIMITS.option))
    .max(LIMITS.options)
    .optional(),
});
export type FormField = z.infer<typeof formFieldSchema>;

export const formSchemaSchema = z.object({
  fields: z
    .array(formFieldSchema)
    .min(1, "Add at least one field to the form.")
    .max(LIMITS.fields),
});
export type FormSchema = z.infer<typeof formSchemaSchema>;

export type FormAnswer = string | number | boolean | string[] | null;
export type FormAnswers = Record<string, FormAnswer>;

/** Scale bounds with defaults (1–5). */
export function scaleBounds(f: FormField): { min: number; max: number } {
  const min = Number.isFinite(f.min) ? Math.round(f.min as number) : 1;
  const max = Number.isFinite(f.max) ? Math.round(f.max as number) : 5;
  return max > min ? { min, max: Math.min(max, min + 20) } : { min: 1, max: 5 };
}

// ---- Workout ---------------------------------------------------------------

export type WeightUnit = "kg" | "lb";

const exerciseSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1, "Every exercise needs a name.").max(LIMITS.exerciseName),
  sets: z.number().int().min(1).max(LIMITS.sets),
  /** reps per set, or seconds per set when measure === 'seconds'. */
  target: z.number().int().min(0).max(3600).nullable(),
  measure: z.enum(["reps", "seconds"]),
  /** null = bodyweight / not tracked. */
  weight: z.number().min(0).max(2000).nullable(),
  restSec: z.number().int().min(0).max(900),
  /** What it is: absent = sets of reps / seconds. The others log distance and
   *  time instead (some also climb or pack), and count toward levels. */
  type: z.enum(CARDIO_TYPES).optional(),
  /** Planned distance / climb / pack (metric). */
  distanceM: z.number().positive().max(CARDIO_LIMITS.distanceM).nullable().optional(),
  climbM: z.number().min(0).max(CARDIO_LIMITS.climbM).nullable().optional(),
  packKg: z.number().min(0).max(CARDIO_LIMITS.packKg).nullable().optional(),
});
export type WorkoutExercise = z.infer<typeof exerciseSchema>;

export const workoutPlanSchema = z.object({
  exercises: z
    .array(exerciseSchema)
    .min(1, "Add at least one exercise.")
    .max(LIMITS.exercises),
  unit: z.enum(["kg", "lb"]),
  /** How run / hike distances are shown (stored in metres). */
  distUnit: z.enum(["km", "mi"]).optional(),
});
export type WorkoutPlan = z.infer<typeof workoutPlanSchema>;

const setLogSchema = z.object({
  exerciseId: idSchema,
  set: z.number().int().min(1).max(LIMITS.sets * 2),
  value: z.number().int().min(0).max(3600).nullable(),
  weight: z.number().min(0).max(2000).nullable(),
  done: z.boolean(),
  at: z.string().max(40).optional(),
  // Runs and hikes only.
  distanceM: z.number().positive().max(CARDIO_LIMITS.distanceM).nullable().optional(),
  timeSec: z.number().int().positive().max(CARDIO_LIMITS.timeSec).nullable().optional(),
  climbM: z.number().min(0).max(CARDIO_LIMITS.climbM).nullable().optional(),
  packKg: z.number().min(0).max(CARDIO_LIMITS.packKg).nullable().optional(),
});
export type WorkoutSetLog = z.infer<typeof setLogSchema>;

export const planDistUnit = (p: Pick<WorkoutPlan, "distUnit">): DistUnit => p.distUnit ?? "km";

export const cardioOf = (
  s: Partial<Cardio>
): Cardio => ({
  distanceM: s.distanceM ?? null,
  timeSec: s.timeSec ?? null,
  climbM: s.climbM ?? null,
  packKg: s.packKg ?? null,
});

// ---- What a completion stores ------------------------------------------------

export type FormEntry = { kind: "form"; schema: FormSchema; answers: FormAnswers };
export type WorkoutEntry = {
  kind: "workout";
  plan: WorkoutPlan;
  sets: WorkoutSetLog[];
  startedAt: string | null;
  finishedAt: string | null;
};
export type CompletionEntry = FormEntry | WorkoutEntry;

export type EntrySchema = FormSchema | WorkoutPlan;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function firstIssue(e: z.ZodError): string {
  const i = e.issues[0];
  return i?.message && !/^Invalid|^Too|^Expected/.test(i.message)
    ? i.message
    : "Some of the form details aren't valid.";
}

/** Validate an activity's entry schema for its kind (builder → DB). */
export function parseEntrySchema(kind: EntryKind, raw: unknown): Parsed<EntrySchema> {
  if (kind === "form") {
    const r = formSchemaSchema.safeParse(raw);
    if (!r.success) return { ok: false, error: firstIssue(r.error) };
    // Select fields need options; drop stray props the type doesn't use.
    for (const f of r.data.fields) {
      if ((f.type === "single_select" || f.type === "multi_select") && !(f.options?.length)) {
        return { ok: false, error: `“${f.label}” needs at least one option.` };
      }
    }
    const ids = new Set<string>();
    for (const f of r.data.fields) {
      if (ids.has(f.id)) return { ok: false, error: "Duplicate field id." };
      ids.add(f.id);
    }
    return { ok: true, value: { fields: r.data.fields.map(cleanField) } };
  }
  const r = workoutPlanSchema.safeParse(raw);
  if (!r.success) return { ok: false, error: firstIssue(r.error) };
  const ids = new Set<string>();
  for (const e of r.data.exercises) {
    if (ids.has(e.id)) return { ok: false, error: "Duplicate exercise id." };
    ids.add(e.id);
  }
  return { ok: true, value: r.data };
}

function cleanField(f: FormField): FormField {
  const out: FormField = { id: f.id, type: f.type, label: f.label, required: f.required };
  if (f.help) out.help = f.help;
  if (f.type === "number") {
    if (f.unit) out.unit = f.unit;
    if (f.min !== undefined) out.min = f.min;
    if (f.max !== undefined) out.max = f.max;
  }
  if (f.type === "scale") {
    const b = scaleBounds(f);
    out.min = b.min;
    out.max = b.max;
  }
  if (f.type === "single_select" || f.type === "multi_select") {
    out.options = Array.from(new Set(f.options ?? []));
  }
  return out;
}

/** Validate + coerce submitted answers against the form they were filled
 *  in. Unknown keys are dropped; required fields must be present. */
export function parseFormAnswers(schema: FormSchema, raw: unknown): Parsed<FormAnswers> {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: FormAnswers = {};
  for (const f of schema.fields) {
    const v = src[f.id];
    let val: FormAnswer = null;
    switch (f.type) {
      case "short_text":
      case "long_text": {
        const s = typeof v === "string" ? v.trim().slice(0, LIMITS.text) : "";
        val = s === "" ? null : s;
        break;
      }
      case "number":
      case "scale": {
        const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
        if (Number.isFinite(n)) {
          const b = f.type === "scale" ? scaleBounds(f) : { min: f.min, max: f.max };
          if (b.min !== undefined && n < b.min)
            return { ok: false, error: `“${f.label}” must be at least ${b.min}.` };
          if (b.max !== undefined && n > b.max)
            return { ok: false, error: `“${f.label}” must be at most ${b.max}.` };
          val = n;
        }
        break;
      }
      case "single_select": {
        val = typeof v === "string" && (f.options ?? []).includes(v) ? v : null;
        break;
      }
      case "multi_select": {
        const arr = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
        const picked = (f.options ?? []).filter((o) => arr.includes(o));
        val = picked.length > 0 ? picked : null;
        break;
      }
      case "yes_no": {
        val = v === true || v === "yes" ? true : v === false || v === "no" ? false : null;
        break;
      }
      case "date": {
        val = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
        break;
      }
      case "time": {
        val = typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : null;
        break;
      }
      case "duration": {
        // Whole minutes (the form collects hours + minutes).
        const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
        if (Number.isFinite(n)) {
          if (n < 0 || n > 100000) return { ok: false, error: `“${f.label}” isn't a valid duration.` };
          val = Math.round(n);
        }
        break;
      }
    }
    if (val === null && f.required) {
      return { ok: false, error: `“${f.label}” is required.` };
    }
    out[f.id] = val;
  }
  return { ok: true, value: out };
}

/** The plan a session actually followed: the activity's plan plus exercises
 *  added during the session (these live only on this completion's snapshot). */
export function planWithExtras(plan: WorkoutPlan, rawExtras: unknown): Parsed<WorkoutPlan> {
  if (!Array.isArray(rawExtras) || rawExtras.length === 0) return { ok: true, value: plan };
  const ids = new Set(plan.exercises.map((e) => e.id));
  const extras = rawExtras.filter((e) => !ids.has((e as { id?: string } | null)?.id ?? ""));
  const r = workoutPlanSchema.safeParse({ ...plan, exercises: [...plan.exercises, ...extras] });
  return r.success
    ? { ok: true, value: r.data }
    : { ok: false, error: r.error.issues[0]?.message ?? "An added exercise isn't valid." };
}

/** Validate a finished session's set log against its plan. */
export function parseWorkoutLog(
  plan: WorkoutPlan,
  raw: unknown
): Parsed<Pick<WorkoutEntry, "sets" | "startedAt" | "finishedAt">> {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const r = z.array(setLogSchema).max(LIMITS.exercises * LIMITS.sets * 2).safeParse(src.sets ?? []);
  if (!r.success) return { ok: false, error: "The workout log isn't valid." };
  const ids = new Set(plan.exercises.map((e) => e.id));
  const sets = r.data.filter((s) => ids.has(s.exerciseId));
  const iso = (v: unknown) =>
    typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
  return {
    ok: true,
    value: { sets, startedAt: iso(src.startedAt), finishedAt: iso(src.finishedAt) },
  };
}

// ---- Display helpers ---------------------------------------------------------

export function formatAnswer(f: FormField, v: FormAnswer | undefined): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") {
    if (f.type === "scale") return `${v} / ${scaleBounds(f).max}`;
    if (f.type === "duration") return formatMinutes(v);
    return f.unit ? `${v} ${f.unit}` : String(v);
  }
  return v;
}

/** 75 → "1h 15m", 45 → "45m", 120 → "2h". */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h === 0 ? `${r}m` : r === 0 ? `${h}h` : `${h}h ${String(r).padStart(2, "0")}m`;
}

export function formatTarget(
  e: WorkoutExercise,
  unit: WeightUnit,
  distUnit: DistUnit = "km"
): string {
  if (e.type) {
    const each = formatCardio(cardioOf(e), distUnit, unit, e.type);
    return e.sets > 1 ? `${e.sets}${each ? ` × ${each}` : "×"}` : each;
  }
  const each =
    e.target === null ? "" : e.measure === "seconds" ? ` × ${e.target}s` : ` × ${e.target}`;
  const w = e.weight !== null && e.weight > 0 ? ` @ ${trimNum(e.weight)} ${unit}` : "";
  return `${e.sets}${each}${w}`;
}

export function trimNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Per-exercise summary of a logged session: sets done, best weight,
 *  volume (Σ reps × weight for rep-based sets). */
export function summarizeWorkout(entry: WorkoutEntry): Array<{
  exercise: WorkoutExercise;
  setsDone: number;
  topWeight: number | null;
  volume: number;
  totalValue: number;
  /** Total distance of a run / hike, in the plan's unit (null otherwise). */
  distance: number | null;
}> {
  return entry.plan.exercises.map((exercise) => {
    const done = entry.sets.filter((s) => s.exerciseId === exercise.id && s.done);
    let top: number | null = null;
    let volume = 0;
    let totalValue = 0;
    let meters = 0;
    for (const s of done) {
      if (s.weight !== null && (top === null || s.weight > top)) top = s.weight;
      if (s.value !== null) totalValue += s.value;
      if (exercise.type) meters += s.distanceM ?? 0;
      if (exercise.measure === "reps" && s.value !== null && s.weight !== null) {
        volume += s.value * s.weight;
      }
    }
    return { exercise, setsDone: done.length, topWeight: top, volume, totalValue, distance: meters > 0 ? round2(toDist(meters, planDistUnit(entry.plan))) : null };
  });
}

/** Short random id for new fields / exercises (stable once saved). */
export function newEntryId(prefix: "f" | "x"): string {
  const rnd =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rnd}`;
}

/** Narrow an untrusted DB value to a CompletionEntry (or null). */
export function asCompletionEntry(v: unknown): CompletionEntry | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.kind === "form") {
    const s = formSchemaSchema.safeParse(o.schema);
    if (!s.success) return null;
    return {
      kind: "form",
      schema: s.data,
      answers: (o.answers && typeof o.answers === "object" ? o.answers : {}) as FormAnswers,
    };
  }
  if (o.kind === "workout") {
    const p = workoutPlanSchema.safeParse(o.plan);
    if (!p.success) return null;
    const sets = z.array(setLogSchema).safeParse(o.sets ?? []);
    return {
      kind: "workout",
      plan: p.data,
      sets: sets.success ? sets.data : [],
      startedAt: typeof o.startedAt === "string" ? o.startedAt : null,
      finishedAt: typeof o.finishedAt === "string" ? o.finishedAt : null,
    };
  }
  return null;
}

// ---- Goal metrics (migration 0093) -------------------------------------------
// A value-based goal sums one logged number per completion:
//   'f:<fieldId>'    a form Number answer
//   'x:<exerciseId>' a workout exercise's reps / seconds (done sets)

export type EntryMetric = { key: string; label: string; unit: string };

export const GOAL_METRIC_RE = /^[fx]:[A-Za-z0-9_-]{1,40}$/;

/** The numbers an activity's entries log that a goal can add up. */
export function entryMetrics(kind: EntryKind | null, schema: unknown): EntryMetric[] {
  if (kind === "form") {
    const s = formSchemaSchema.safeParse(schema);
    if (!s.success) return [];
    return s.data.fields
      .filter((f) => f.type === "number" || f.type === "duration")
      .map((f) => ({
        key: `f:${f.id}`,
        label: f.label || (f.type === "duration" ? "Duration" : "Number"),
        unit: f.type === "duration" ? "min" : f.unit ?? "",
      }));
  }
  if (kind === "workout") {
    const p = workoutPlanSchema.safeParse(schema);
    if (!p.success) return [];
    return p.data.exercises.map((e) => ({
      key: `x:${e.id}`,
      label: e.name || "Exercise",
      unit: e.type ? planDistUnit(p.data) : e.measure === "seconds" ? "s" : "reps",
    }));
  }
  return [];
}

/** The amount one logged entry contributes to a metric (null = none). A run or
 *  hike adds its distance, in `distUnit` (default: the unit it was logged in). */
export function metricValue(
  entry: CompletionEntry,
  key: string,
  distUnit?: string
): number | null {
  const id = key.slice(2);
  if (key.startsWith("f:") && entry.kind === "form") {
    const v = entry.answers[id];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  }
  if (key.startsWith("x:") && entry.kind === "workout") {
    let sum = 0;
    let any = false;
    if (entry.plan.exercises.find((e) => e.id === id)?.type) {
      const meters = entry.sets
        .filter((s) => s.exerciseId === id && s.done)
        .reduce((n, s) => n + (s.distanceM ?? 0), 0);
      const unit = distUnit === "km" || distUnit === "mi" ? distUnit : planDistUnit(entry.plan);
      return meters > 0 ? toDist(meters, unit) : null;
    }
    for (const s of entry.sets) {
      if (s.exerciseId === id && s.done && s.value !== null) {
        sum += s.value;
        any = true;
      }
    }
    return any ? sum : null;
  }
  return null;
}
