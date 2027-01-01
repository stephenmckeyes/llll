// Where a goal ends, so it's never mixed up with what you do for it each week (user, Dec 31:
// specific and measurable, for everyone, without making it longer). "Run a half marathon"
// already says it, so that's picked for them; "Learn Spanish" doesn't, so they're asked, with
// a few to choose from. Keeping at it without one is fine too.

import type { DistUnit } from "./cardio";
import type { Goal, MissionKind } from "./mission";

export const LANGUAGES =
  "spanish|french|german|italian|portuguese|japanese|korean|chinese|mandarin|cantonese|arabic|hebrew|russian|ukrainian|hindi|english|greek|turkish|dutch|swedish|norwegian|danish|finnish|vietnamese|thai|tagalog|swahili|sign language|asl";
export const INSTRUMENTS = "guitar|piano|ukulele|violin|cello|drums?|flute|saxophone|trumpet|banjo|harmonica";

/** "Practice Spanish": clearer on a calendar than "Practice". */
export function practiceOf(text: string): string {
  const what = text.toLowerCase().match(new RegExp(`\\b(${LANGUAGES}|${INSTRUMENTS})\\b`))?.[1];
  if (!what) return "Practice";
  if (what === "asl") return "Practice ASL";
  return `Practice ${new RegExp(`^(${LANGUAGES})$`).test(what) && what !== "sign language" ? what.charAt(0).toUpperCase() + what.slice(1) : what}`;
}

/** "Study 45 minutes a day": how long they said themselves. */
export function minutesIn(text: string): number | null {
  const m = text.toLowerCase().match(/\b(\d{1,3})\s*-?\s*(min(?:ute)?s?|hours?|hrs?)\b/);
  const n = m ? Number(m[1]) * (m[2].startsWith("h") ? 60 : 1) : 0;
  return n > 0 && n <= 600 ? n : null;
}

/** How often or how long, and the year, say nothing about where it ends. */
const HABIT = /\b\d+\s*-?\s*(x|times?|days?|nights?|min\w*|hours?|hrs?)\s*(a|per|each|every)\s*(day|night|week|month)\b|\b(every ?day|each day|every night|daily)\b/gi;
const YEAR = /\b(in )?20\d\d\b/gi;
const LENGTH = /\b\d+\s*-?\s*(min\w*|hours?|hrs?)\b/gi;
/** Here a length is how long you do it. In a sport it can be the goal: "a 2-minute plank". */
const byLength = (kind: MissionKind) => kind === "learn" || kind === "other" || kind === "fitness";
/** Someone else says what passing is. */
const TEST = /\b(exam|test|pass|certif\w*|licen[cs]e)\b/;
/** It's for a day that's already set. */
const DATED = /\b(exam|test|recital|concert|wedding|trip|tournament|competition|race|graduat\w*)\b/;
const ENDS = /\bfor (a|one|\d+) (week|month|year)s?\b|\b(degree|finish|complete|one|first|once|write|build|paint|move|launch|publish)\b/;
const GOES_ON = /\b(learn|study|practi[cs]e|improve|better|fluent|speak|more|less|stronger|strength|muscles?|fit|fitter|fitness|shape|healthy|healthier|health|weight|energy|sleep|habit|every ?day|daily)\b/;
const UP = /\b(mount(ain)?s?|mt\.?|summit|peaks?|volcano)\b/;

/** "Learn spanish" is how people type it. */
export const inCapitals = (text: string): string =>
  text
    .replace(new RegExp(`\\b(${LANGUAGES.replace("sign language|asl", "asl")})\\b`, "g"), (w) => (w === "asl" ? "ASL" : w.charAt(0).toUpperCase() + w.slice(1)))
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** "Study Spanish 20 minutes a day" is what they do, not where it gets them: "Study Spanish".
 *  Null when it isn't like that. The goal is the finish line then. */
export function doesEach(text: string, kind: MissionKind): string | null {
  const often = text.replace(HABIT, " ");
  const left = byLength(kind) ? often.replace(LENGTH, " ") : often;
  if (left === text) return null;
  const what = left.replace(YEAR, " ").replace(/\s+/g, " ").trim().replace(/( (for|at|in|about|least))+$/i, "");
  return what.length > 2 ? what : null;
}

export const isDated = (text: string): boolean => DATED.test(text.toLowerCase());

export type FinishLine = {
  /** Their goal says it already. Null = they have to. */
  said: string | null;
  offers: string[];
  /** What their own words are for. */
  own: { label: string; hint: string };
};

const OWN = { label: "Something else", hint: "What will you be able to do?" };
const TIME = { label: "Beat a time", hint: "Under 2 hours" };

function offersFor(said: string, kind: MissionKind, unit: DistUnit): string[] {
  const t = said.toLowerCase();
  const mi = unit === "mi";
  const language = t.match(new RegExp(`\\b(${LANGUAGES})\\b`))?.[1];
  if (language) {
    const it = language === "sign language" ? language : inCapitals(language);
    return [`Hold a 10-minute conversation in ${it}`, `Finish a beginner ${it} course`, "Watch a show without subtitles", "Pass a test"];
  }
  if (new RegExp(`\\b(${INSTRUMENTS})\\b`).test(t)) return ["Play one song start to finish", "Learn five songs", "Play for friends"];
  if (/\bread/.test(t)) return ["Finish one book", "Finish 12 books", "Read every day for a month"];
  if (/\bsleep/.test(t)) return ["Be in bed on time every night for a month"];
  switch (kind) {
    case "run":
      return ["Run a 5K", "Run a 10K", "Run a half marathon"];
    case "hike":
      return [...(UP.test(t) ? ["Get to the top"] : []), ...(mi ? ["Hike 5 miles", "Hike 10 miles"] : ["Hike 8 km", "Hike 16 km"])];
    case "bike":
      return mi ? ["Ride 25 miles", "Ride 50 miles"] : ["Ride 40 km", "Ride 80 km"];
    case "swim":
      return mi ? ["Swim 25 yards without stopping", "Swim 500 yards without stopping", "Swim 1 mile"] : ["Swim 25 m without stopping", "Swim 500 m without stopping", "Swim 1500 m"];
    case "ski":
      return mi ? ["Ski 5 miles", "Ski 15 miles"] : ["Ski 10 km", "Ski 25 km"];
    case "climb":
      return ["Get to the top", "Climb a 5.9 without falling", "Lead a route"];
    case "paddle":
      return [mi ? "Paddle 5 miles" : "Paddle 8 km", "Get back in by myself after a flip", "Do an overnight trip"];
    case "downhill":
      return ["Get down a green run without falling", "Get down a blue run"];
    case "surf":
      return ["Stand up on a wave", "Ride one all the way in"];
    case "dive":
      return ["Get certified", "Do 10 dives"];
    case "skydive":
      return ["Do one jump", "Get my license"];
    case "strength":
      return ["Do a pull-up", "Do 20 push-ups in a row", "Hold a plank for 2 minutes"];
    case "fitness":
      return ["Walk every day for a month", "Run a 5K", "Do 10 push-ups in a row"];
    case "learn":
      return ["Finish a beginner course", "Make something with it", "Teach it to a friend"];
    default:
      // "Visit Japan" ends, "Be more patient" doesn't, and only they know about the rest.
      return GOES_ON.test(t) || doesEach(t, kind) ? [] : ["Finish it"];
  }
}

/** `place` = an adventure they picked, which is done once they've done it. */
export function finishLine(text: string, goal: Goal, unit: DistUnit, place: { race: boolean } | null = null): FinishLine {
  const { kind } = goal;
  const timed = kind === "triathlon" || (goal.size !== null && kind !== "hike");
  if (place) return { said: "Finish it", offers: [], own: place.race || kind === "triathlon" ? TIME : OWN };
  if (timed || goal.size) return { said: "Finish it", offers: [], own: timed ? TIME : OWN };
  // A friend sent it with where they want to get to, "Learn Spanish (…)".
  if (text.includes("(")) return { said: "Finish it", offers: [], own: OWN };
  const t = text.toLowerCase().replace(HABIT, " ").replace(YEAR, " ");
  const number = /\d/.test((byLength(kind) ? t.replace(LENGTH, " ") : t).replace(/\bfor \d+ (week|month|year)s?\b/, ""));
  const said = TEST.test(t) ? "Pass it" : number ? "Hit that number" : DATED.test(t) || ENDS.test(t) ? "Finish it" : null;
  return said ? { said, offers: [], own: OWN } : { said: null, offers: offersFor(text, kind, unit), own: OWN };
}

/** To show next to the goal: nothing when the goal is the finish line itself. */
export const besideName = (name: string, finish: string | null | undefined): string | null => {
  const f = finish?.trim();
  return f && f.toLowerCase() !== name.toLowerCase() ? f : null;
};

const LABEL = "Finish line: ";
/** Its notes, with the finish line on top. An earlier one makes way. */
export function finishNotes(finish: string | null | undefined, notes: string | null | undefined): string | null {
  const rest = (notes ?? "").replace(new RegExp(`^${LABEL}.*(\\n+|$)`), "");
  return [finish ? `${LABEL}${finish}` : "", rest].filter(Boolean).join("\n\n") || null;
}

/** "Hold a 10-minute conversation by Mar 31", "Under 2 hours, on Oct 4". */
export function sayFinish(finish: string | null | undefined, day: string | null, onDay: boolean): string {
  if (!day) return finish ?? "";
  if (!finish) return `${onDay ? "On" : "By"} ${day}`;
  return onDay ? `${finish}, on ${day}` : `${finish} by ${day}`;
}
