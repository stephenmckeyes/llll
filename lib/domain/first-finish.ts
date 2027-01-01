// "Learn Spanish" has no end of its own, so a date for it means nothing. For goals like that the
// planner asks what to get to first, and offers a few (user, Dec 31). A goal that already says
// when it's done ("read 12 books", "pass the bar exam") is left alone.

import type { MissionKind } from "./mission";

export const LANGUAGES =
  "spanish|french|german|italian|portuguese|japanese|korean|chinese|mandarin|cantonese|arabic|hebrew|russian|ukrainian|hindi|english|greek|turkish|dutch|swedish|norwegian|danish|finnish|vietnamese|thai|tagalog|swahili|sign language|asl";
export const INSTRUMENTS = "guitar|piano|ukulele|violin|cello|drums?|flute|saxophone|trumpet|banjo|harmonica";

/** A number, a test or a day it's for: it ends by itself. */
const ENDS = /\d|\b(exam|test|pass|certif\w*|licen[cs]e|degree|graduat\w*|finish|complete|race|recital|concert|wedding|trip|tournament|one|first)\b/;
const GOES_ON = /\b(learn|study|practi[cs]e|improve|better|fluent|speak|more|less|stronger|strength|muscles?|fit|fitter|fitness|shape|healthy|healthier|health|weight|energy|sleep|habit|every ?day|daily)\b/;

/** "Practice Spanish": clearer on a calendar than "Practice". */
export function practiceOf(text: string): string {
  const what = text.toLowerCase().match(new RegExp(`\\b(${LANGUAGES}|${INSTRUMENTS})\\b`))?.[1];
  if (!what) return "Practice";
  if (what === "asl") return "Practice ASL";
  return `Practice ${new RegExp(`^(${LANGUAGES})$`).test(what) && what !== "sign language" ? what.charAt(0).toUpperCase() + what.slice(1) : what}`;
}

/** What they could get to first. Null = it has an end already, or it's a thing you do on a day. */
export function firstFinishes(text: string, kind: MissionKind): string[] | null {
  if (kind !== "learn" && kind !== "fitness" && kind !== "strength" && kind !== "other") return null;
  // Already has one: a friend sent it with where they want to get to, "Learn Spanish (…)".
  if (text.includes("(")) return null;
  const t = text.toLowerCase();
  const language = new RegExp(`\\b(${LANGUAGES})\\b`).test(t);
  const instrument = new RegExp(`\\b(${INSTRUMENTS})\\b`).test(t);
  if (ENDS.test(t) || !(GOES_ON.test(t) || language || instrument)) return null;
  if (language) return ["Hold a 10-minute conversation", "Finish a beginner course", "Watch a show without subtitles", "Pass a test"];
  if (instrument) return ["Play one song start to finish", "Learn five songs", "Play for friends"];
  if (/\bread/.test(t)) return ["Finish one book", "Finish 12 books", "Read every day for a month"];
  if (/\bsleep/.test(t)) return ["Be in bed on time every night for a month"];
  if (kind === "learn") return ["Finish a beginner course", "Make something with it", "Teach it to a friend"];
  if (kind === "strength") return ["Do a pull-up", "Do 20 push-ups in a row", "Hold a plank for 2 minutes"];
  if (kind === "fitness") return ["Walk every day for a month", "Run a 5K", "Do 10 push-ups in a row"];
  return [];
}

/** Their words with where they want to get to: "Learn Spanish (hold a 10-minute conversation)". */
export function withFinish(name: string, finish: string | null | undefined): string {
  const f = finish?.trim();
  if (!f) return name;
  // "I can…" and "MCAT" keep their capital.
  const low = /^[A-Z][a-z]/.test(f) ? f.charAt(0).toLowerCase() + f.slice(1) : f;
  return `${name.slice(0, 116 - Math.min(low.length, 60))} (${low.slice(0, 60)})`;
}
