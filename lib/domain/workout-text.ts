// ---------------------------------------------------------------------------
// A workout plan as plain text: pasted from notes, a coach's message or any AI. Lines it
// can't read become that workout's notes, so nothing is lost and it's clear where it
// belongs. Pure + tested.
//
//   Mon: Upper body, 45 min
//   Bench press 3x5 @ 135 lb, rest 2 min
//   Tue: Easy run, 30 min
//   Run 3 mi
// ---------------------------------------------------------------------------

import { EASY_PACE, M_PER_MI, M_PER_YD, type CardioType, type DistIn, type DistUnit } from "./cardio";
import { LIMITS, newEntryId, type WeightUnit, type WorkoutExercise } from "./entries";
import { MAX_SESSIONS, type Body, type Kind, type Session } from "./workout-plan";

const DAY = "mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?)?(?:day)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const DAYS_FIRST = new RegExp(`^(?:\\W*)((?:${DAY})s?(?:\\s*(?:,|/|&|\\+|and)\\s*(?:${DAY})s?)*)\\b\\W*(.*)$`, "i");
const NUMBERED = /^\W*day\s*(\d{1,2})\b\W*(.*)$/i;
const ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const SPORT: Array<[CardioType, RegExp]> = [
  ["swim", /\bswim/i],
  ["bike", /\b(bik|cycl|ride\b|spin\b)/i],
  ["ski", /\bski\b|\bskiing/i],
  ["hike", /\b(hik|walk|ruck|stairs)/i],
  ["run", /\b(run|jog|sprint|strides?\b|tempo|fartlek)/i],
];
const sportOf = (s: string) => SPORT.find(([, re]) => re.test(s))?.[0] ?? null;
const CALM = /yoga|stretch|mobility|balance|pilates|foam roll/i;
const HARD = /interval|tempo|sprint|threshold|\bhard\b|\bfast\b|hiit|hills?\b|fartlek|repeats/i;

const N = "(\\d+(?:[.,]\\d+)?)";
const UNIT = "(seconds?|secs?|s|minutes?|mins?|min|hours?|hrs?|h|km|kilometers?|k|miles?|mi|meters?|metres?|m|yards?|yds?|yd|reps?)";
const SETS = new RegExp(`(\\d{1,2})\\s*(?:x|×|\\*|sets?\\s*(?:of|x|×)?)\\s*${N}(?:\\s*(?:-|–|to)\\s*\\d+)?\\s*${UNIT}?(?![a-z])`, "i");
const ONE = new RegExp(`${N}\\s*${UNIT}(?![a-z])`, "i");
const WEIGHT = new RegExp(`(?:@|at|with|,)?\\s*${N}\\s*(lbs?|pounds?|kgs?|kilos?)(?![a-z])`, "i");
// "4x8 @ 135", in whatever the plan is in. Under 20 it's how hard it should feel, not a weight.
const BARE = /@\s*(\d{2,4}(?:[.,]\d+)?)(?![\d.,]*\s*[a-z%])/i;
/** As many as they can: sets with no number. */
const MOST = /(\d{1,2})\s*(?:x|×|\*|sets?\s*(?:of|x|×)?)\s*(?:amrap|max(?:imum)?(?: reps)?|to failure|failure)\b/i;
const EFFORT = /\b(easy|steady|recovery|intervals?|repeats?|tempo|threshold|fast|hard|warm[- ]?up|cool[- ]?down)\b/i;
const REST = new RegExp(`[,(;]?\\s*(?:with\\s+)?(?:rest(?:\\s*(?:for|of|:))?\\s*${N}\\s*(seconds?|secs?|s|minutes?|mins?|min|m)?|${N}\\s*(seconds?|secs?|s|minutes?|mins?|min)\\s*(?:of\\s*)?rest)(?:\\s*between(?: sets)?)?\\)?`, "i");
const num = (s: string) => Number(s.replace(",", "."));

/** Seconds or metres for a number with its unit; null when it only counts. */
function measure(n: number, unit: string | undefined, sport: CardioType | null): { sec?: number; m?: number; in?: DistIn } | null {
  const u = (unit ?? "").toLowerCase();
  if (/^s/.test(u)) return { sec: n };
  if (/^h/.test(u)) return { sec: n * 3600 };
  if (/^min/.test(u)) return { sec: n * 60 };
  if (/^(km|kilo|k$)/.test(u)) return { m: n * 1000, in: "km" };
  if (/^mi/.test(u)) return { m: n * M_PER_MI, in: "mi" };
  if (/^y/.test(u)) return { m: n * M_PER_YD, in: "yd" };
  // "3 x 2 m" of a plank is minutes; "6 x 400 m" of running isn't.
  if (/^m/.test(u)) return sport || n >= 20 ? { m: n, in: "m" } : { sec: n * 60 };
  return null;
}

const NAMED: Record<CardioType, string> = { run: "Run", hike: "Walk", bike: "Ride", swim: "Swim", ski: "Ski" };
const tidy = (s: string) => s.replace(/^[\s\-–•*.:,;)\d]*(?=[a-z])/i, "").replace(/[\s\-–:,;@(]+$/, "").trim();

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One line as an exercise. Null when it isn't one. `day` = the sport the workout is called by. */
function readExercise(line: string, unit: WeightUnit, day: CardioType | null = null): WorkoutExercise | null {
  let rest = line;
  let restSec: number | null = null;
  const r = rest.match(REST);
  if (r) {
    const n = num(r[1] ?? r[3]);
    const u = r[2] ?? r[4] ?? "";
    restSec = Math.min(900, Math.round(/^m/i.test(u) || (!u && n <= 5) ? n * 60 : n));
    rest = rest.replace(r[0], " ");
  }
  const w = rest.match(WEIGHT);
  let weight: number | null = null;
  let said: WeightUnit | null = null;
  if (w) {
    said = /^k/i.test(w[2]) ? "kg" : "lb";
    weight = num(w[1]);
    rest = rest.replace(w[0], " ");
  } else {
    const bare = rest.match(BARE);
    if (bare && num(bare[1]) >= 20) {
      weight = num(bare[1]);
      rest = rest.replace(bare[0], " ");
    }
  }
  const most = rest.match(MOST);
  if (most) {
    const name = tidy(rest.replace(most[0], " ").replace(/\s+/g, " "));
    if (name) return { id: newEntryId("x"), name: capital(name).slice(0, LIMITS.exerciseName), sets: Math.min(LIMITS.sets, Number(most[1]) || 1), target: null, measure: "reps", weight, restSec: restSec ?? 90 };
  }
  const s = rest.match(SETS);
  const one = s ? null : rest.match(ONE);
  const hit = s ?? one;
  if (!hit) return null;
  const words = tidy(rest.replace(hit[0], " ").replace(/\s+/g, " ").replace(/\b(of|for)\s*$/i, "").replace(/^\s*(of|for)\b/i, ""));
  const name = words.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const n = num(s ? s[2] : one![1]);
  // "8 x 400 m" under Tuesday's run, or "Intervals: 8 x 400 m" anywhere. A carry of 40 m is still a lift.
  const guess = EFFORT.test(line) || (day && !name) ? (day ?? "run") : null;
  const sized = guess && measure(n, s ? s[3] : one![2], guess);
  const sport = sportOf(line) ?? (sized && (sized.m || (day && (sized.sec ?? 0) >= 60)) ? guess : null);
  if (!name && !sport) return null;
  const size = measure(n, s ? s[3] : one![2], sport);
  // "45 minutes" on its own is how long the workout is, not something to do.
  if (!s && !sport && (!size?.sec || n === 0)) return null;
  const base = {
    id: newEntryId("x"),
    name: capital(name || NAMED[sport ?? "run"]).slice(0, LIMITS.exerciseName),
    sets: Math.max(1, Math.min(LIMITS.sets, s ? Number(s[1]) : 1)),
  };
  if (sport && size)
    return {
      ...base, target: null, measure: "reps", weight: null, restSec: restSec ?? 0, type: sport,
      distanceM: size.m ?? null, climbM: null, packKg: null,
      ...(size.sec ? { timeSec: Math.round(size.sec) } : {}),
      ...(size.in ? { distIn: size.in } : {}),
    };
  const inPlan = weight === null ? null : said && said !== unit ? (unit === "lb" ? weight / 0.45359237 : weight * 0.45359237) : weight;
  return {
    ...base,
    target: Math.min(3600, Math.round(size?.sec ?? n)),
    measure: size?.sec ? "seconds" : "reps",
    weight: inPlan === null ? null : Math.round(inPlan * 2) / 2,
    restSec: restSec ?? 90,
  };
}

function bodyOf(name: string): Body {
  if (/upper/i.test(name)) return "upper";
  if (/lower|\blegs?\b/i.test(name)) return "lower";
  if (/\bpush\b/i.test(name)) return "push";
  if (/\bpull\b/i.test(name)) return "pull";
  return "all";
}

/** The workouts in a text. `unread` = how many lines went into notes. */
export function readWorkouts(text: string, units: { unit: WeightUnit; distUnit: DistUnit }): { sessions: Session[]; unit: WeightUnit; distUnit: DistUnit; unread: number } {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[*_#`|]+/g, " ").trim()).filter(Boolean);
  // What most of it is written in.
  const many = (re: RegExp) => (text.match(re) ?? []).length;
  const unit: WeightUnit = many(/\d\s*(kgs?|kilos?)\b/gi) > many(/\d\s*(lbs?|pounds?)\b/gi) ? "kg" : many(/\d\s*(lbs?|pounds?)\b/gi) ? "lb" : units.unit;
  const distUnit: DistUnit = many(/\d\s*(km|k)\b/gi) > many(/\d\s*(mi|miles?)\b/gi) ? "km" : many(/\d\s*(mi|miles?)\b/gi) ? "mi" : units.distUnit;
  type Draft = { days: number[]; name: string; minutes: number | null; list: WorkoutExercise[]; notes: string[] };
  const out: Draft[] = [];
  let unread = 0;
  for (const line of lines) {
    const named = line.match(DAYS_FIRST);
    const numbered = named ? null : line.match(NUMBERED);
    if (named || numbered) {
      const days = named
        ? [...new Set(named[1].toLowerCase().match(new RegExp(DAY, "g"))!.map((d) => ORDER.indexOf(d.slice(0, 3))))]
        : [Math.min(6, Math.max(0, Number(numbered![1]) - 1))];
      const said = (named ?? numbered)![2].trim();
      if (/^(rest|off|recovery)\b/i.test(said) && !/\d/.test(said)) continue;
      const time = said.match(/(\d+)\s*(min(?:ute)?s?|hours?|hrs?|h)\b/i);
      const own = readExercise(said, unit);
      // "Tue: run 3 mi" is the whole workout in one line.
      const list = own && (own.type || SETS.test(said)) ? [own] : [];
      const name = tidy((list.length ? own!.name : said.replace(time?.[0] ?? "", " ")).replace(/\(\s*\)/g, "").replace(/\s+/g, " "));
      out.push({ days, name: capital(name).slice(0, 60), minutes: time ? Number(time[1]) * (/^h/i.test(time[2]) ? 60 : 1) : null, list, notes: [] });
      continue;
    }
    const at = out[out.length - 1];
    // A title above the first day isn't part of any workout.
    if (!at) continue;
    const e = readExercise(line, unit, sportOf(at.name));
    if (e && at.list.length < LIMITS.exercises) at.list.push(e);
    else {
      at.notes.push(line.replace(/^[-–•]\s*/, ""));
      unread++;
    }
  }
  const sessions = out.slice(0, MAX_SESSIONS).map((d): Session => {
    const lifts = d.list.some((e) => !e.type);
    const words = `${d.name} ${d.list.map((e) => e.name).join(" ")}`;
    const kind: Kind = CALM.test(d.name) ? "balance" : lifts ? "strength" : d.list.some((e) => e.sets > 1) || HARD.test(words) ? "hard" : d.list.length || sportOf(d.name) || /cross[- ]?train|cardio|ellip|\brow(ing)?\b|class\b/i.test(d.name) ? "easy" : "strength";
    const timed = d.list.reduce((a, e) => a + ((e.timeSec ?? (e.type && e.distanceM ? (e.distanceM / 1000) * EASY_PACE[e.type] * 60 : 0)) + e.restSec) * e.sets, 0) / 60;
    const minutes = d.minutes ?? (kind === "strength" ? 45 : kind === "balance" ? 15 : timed >= 10 ? Math.round(timed / 5) * 5 : 30);
    return {
      id: newEntryId("x").replace(/[^a-z0-9]/g, "").slice(0, 20),
      kind,
      name: d.name,
      minutes: Math.max(5, Math.min(600, minutes)),
      body: kind === "strength" ? bodyOf(d.name) : "all",
      slot: null,
      time: null,
      notes: d.notes.join("\n").slice(0, 1000),
      workout: d.list.length ? { unit, distUnit, exercises: d.list } : null,
      days: d.days,
    };
  });
  return { sessions, unit, distUnit, unread };
}

/** What to paste into any AI assistant. Nothing about the person is in it. */
export const WORKOUT_PROMPT = `Write my workout plan for one week as plain text, in exactly this format and nothing else:

Mon: Upper body, 45 min
Bench press 3x5 @ 135 lb, rest 2 min
Pull-up 3x8, rest 90 s
Plank 3x40 s
Tue: Easy run, 30 min
Run 3 mi
Thu: Intervals, 40 min
Run 6x400 m, rest 2 min

Rules:
- Start each workout with its day (Mon, Tue, Wed, Thu, Fri, Sat or Sun), a colon, its name and how many minutes it takes.
- Then one exercise per line: its name, sets x reps (or seconds, minutes, miles, km or meters), the weight if there is one, and the rest.
- Leave out days off.
- Use common exercise names, such as Squat, Romanian deadlift or Dumbbell row.
- Ask me first about my goal, my experience, the days I have and what equipment I can use.`;
