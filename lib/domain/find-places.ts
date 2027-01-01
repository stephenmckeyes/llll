// ---------------------------------------------------------------------------
// The planner's box as a search: which races, routes and places fit the words so far
// (user, Dec 31). Nothing here decides for them; it's what gets offered under the box.
// ---------------------------------------------------------------------------

import { haversineKm, type AdventureCategory } from "./adventures";
import { asRun } from "./good-run";
import { askedRace, isRaceFor, isRouteFor, type Raceable, type RaceSport } from "./races";

/** Words that say what kind of thing it is, not which one. */
const GENERIC = new Set(
  "hike hiking climb climbing run running ride riding biking bike swim swimming ski skiing walk walking paddle surf dive learn get the and with for first all half full marathon marathons ultra ultramarathon triathlon triathlons tri ironman sprint olympic race official mile miles mount mountain trail lake peak river point ridge loop creek pass day days week month year my our from into over under".split(" ")
);

export type Findable = Raceable & { category: AdventureCategory; name: string; place: string; lat: number; lng: number; eventOn: string | null };
export type Found<T> = { races: T[]; routes: T[]; named: T[] };

const sameSport = (p: Findable, sport: RaceSport) => p.category === sport || (sport === "run" && p.goodRun === true);

/** What fits the words so far: races and routes for a distance, else places with that name. */
export function findPlaces<T extends Findable>(places: T[], text: string, city: { lat: number; lng: number } | null, today: string): Found<T> {
  const asked = askedRace(text);
  const typed = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // "100 mile race" is about the distance, not a name with 100 in it.
  const words = typed.filter((w) => w.length > 2 && !GENERIC.has(w) && !(asked && /^\d/.test(w)));
  // "Mount Marathon" is a name even though neither word says much alone.
  const whole = !asked && typed.length > 1 ? typed.join(" ") : null;
  const hits = (s: string) => words.filter((w) => s.toLowerCase().includes(w)).length + (whole && s.toLowerCase().includes(whole) ? 10 : 0);
  const scored = places.map((p) => ({ p, name: hits(p.name), score: hits(p.name) * 2 + hits(p.place), away: city ? haversineKm(city, p) : 0 }));
  type Scored = (typeof scored)[number];
  // The one they named, then the nearest; without a city, the next one to come.
  const day = (p: T) => (p.eventOn && p.eventOn >= today ? p.eventOn : "9999");
  const best = (a: Scored, b: Scored) => b.score - a.score || a.away - b.away || day(a.p).localeCompare(day(b.p)) || a.p.name.localeCompare(b.p.name);
  const list = (keep: (x: Scored) => boolean) => scored.filter(keep).sort(best).map((x) => x.p);
  if (!asked) return { races: [], routes: [], named: list((x) => x.name > 0).slice(0, 4) };
  const named = list((x) => x.name > 0 && sameSport(x.p, asked.sport) && !isRaceFor(x.p, asked)).slice(0, 2);
  return {
    races: list((x) => isRaceFor(x.p, asked)),
    // They asked to run it, so a hiking trail is planned as a run too.
    routes: list((x) => isRouteFor(x.p, asked) && !named.includes(x.p)).slice(0, 3).map((p) => (p.category === "hike" ? { ...p, ...asRun(p) } : p)),
    named,
  };
}
export const foundAny = <T,>(f: Found<T>) => f.races.length + f.routes.length + f.named.length > 0;
