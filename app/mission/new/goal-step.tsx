"use client";

// The planner's first question. The box is theirs: the button right under it always goes with
// their own words. When those sound like a race or a place, the ones that fit show up below,
// as something they may pick, never have to.

import Link from "next/link";
import { useMemo, useState } from "react";

import { BackButton } from "@/app/_components/back-button";
import { CityPicker } from "@/app/_components/city-picker";
import { adventureBasics, CATEGORY_LABEL, haversineKm } from "@/lib/domain/adventures";
import { shortCity, type City } from "@/lib/domain/city";
import { asRun } from "@/lib/domain/good-run";
import { pickNearby } from "@/lib/domain/mission";
import { askedRace, eventWhen, isRaceFor, isRouteFor, raceName, type RaceKey } from "@/lib/domain/races";

import type { PlaceOption } from "./planner";
import { field, primary } from "./styles";

/** Words that say what kind of thing it is, not which one. */
const GENERIC = new Set(
  "hike hiking climb climbing run running ride riding biking bike swim swimming ski skiing walk walking paddle surf dive learn get the and with for first all half full marathon marathons ultra ultramarathon triathlon triathlons tri ironman sprint olympic race official mile miles mount mountain trail lake peak river point ridge loop creek pass day days week month year my our from into over under".split(" ")
);

export type Found = { races: PlaceOption[]; routes: PlaceOption[]; named: PlaceOption[] };

/** What fits the words so far: races and routes for a distance, else places with that name. */
export function findPlaces(places: PlaceOption[], text: string, city: City | null, today: string): Found {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !GENERIC.has(w));
  const hits = (s: string) => words.filter((w) => s.toLowerCase().includes(w)).length;
  const scored = places.map((p) => ({ p, name: hits(p.name), score: hits(p.name) * 2 + hits(p.place), away: city ? haversineKm(city, p) : 0 }));
  type Scored = (typeof scored)[number];
  // The one they named, then the nearest; without a city, the next one to come.
  const day = (p: PlaceOption) => (p.eventOn && p.eventOn >= today ? p.eventOn : "9999");
  const best = (a: Scored, b: Scored) => b.score - a.score || a.away - b.away || day(a.p).localeCompare(day(b.p)) || a.p.name.localeCompare(b.p.name);
  const list = (keep: (x: Scored) => boolean) => scored.filter(keep).sort(best).map((x) => x.p);
  const asked = askedRace(text);
  if (!asked) return { races: [], routes: [], named: list((x) => x.name > 0).slice(0, 4) };
  return {
    races: list((x) => isRaceFor(x.p, asked)),
    // They asked to run it, so a hiking trail is planned as a run too.
    routes: list((x) => isRouteFor(x.p, asked)).slice(0, 3).map((p) => (p.category === "hike" ? asRun(p) : p)),
    named: list((x) => x.name > 0 && !isRaceFor(x.p, asked)).slice(0, 2),
  };
}
export const foundAny = (f: Found) => f.races.length + f.routes.length + f.named.length > 0;

const FEW = 4;

export function GoalStep({
  places,
  city,
  onCity,
  text,
  onText,
  unit,
  today,
  onSay,
  onPick,
}: {
  places: PlaceOption[];
  city: City | null;
  onCity: (c: City | null) => void;
  text: string;
  onText: (t: string) => void;
  unit: "km" | "mi";
  today: string;
  /** Their own words. */
  onSay: (text: string) => void;
  onPick: (p: PlaceOption, race: RaceKey | null) => void;
}) {
  const [allFor, setAllFor] = useState<string | null>(null);
  const nearby = useMemo(() => (city ? pickNearby(places, city) : []), [places, city]);
  const found = useMemo(() => findPlaces(places, text, city, today), [places, text, city, today]);
  const any = foundAny(found);
  const asked = askedRace(text);
  const said = text.trim();
  const all = allFor === said;
  const pick = (p: PlaceOption) => onPick(p, asked?.exact ?? null);
  const row = { unit, today, onPick: pick };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <BackButton href="/" label="Calendar" />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">What are you getting ready for?</h1>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (said) onSay(said);
        }}
      >
        <input
          type="text"
          value={text}
          onChange={(e) => onText(e.target.value)}
          maxLength={120}
          placeholder="Run a half marathon, learn Spanish…"
          aria-label="What you're getting ready for"
          className={field}
        />
        <button type="submit" disabled={!said} className={primary}>
          {any ? <span className="block truncate">Go with “{said}”</span> : "Next"}
        </button>
      </form>

      {found.named.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Or pick one of these</h2>
          <Places list={found.named} {...row} />
        </section>
      )}
      {found.races.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Or pick the race you&rsquo;re doing</h2>
          <Places list={all ? found.races : found.races.slice(0, FEW)} {...row} />
          {!all && found.races.length > FEW && (
            <button type="button" onClick={() => setAllFor(said)} className="min-h-11 self-start text-sm font-medium underline underline-offset-2">
              Show all {found.races.length} races
            </button>
          )}
          {!city && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Your city puts the closest ones first.</p>
              <CityPicker city={null} onChange={onCity} bare />
            </div>
          )}
        </section>
      )}
      {found.routes.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Or a route about that long, any day you like</h2>
          <Places list={found.routes} {...row} />
        </section>
      )}

      {!any && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{city ? `Or something near ${shortCity(city)}` : "Or something near you"}</h2>
          {city ? (
            nearby.length > 0 ? (
              <Places list={nearby} {...row} />
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing in the list close to {shortCity(city)} yet.</p>
            )
          ) : (
            <CityPicker city={null} onChange={onCity} bare />
          )}
        </section>
      )}
      <Link href="/adventures" className="-mt-2 self-start py-2 text-sm font-medium underline underline-offset-2">
        See all {places.length} adventures
      </Link>
      <Link href="/" className="min-h-11 self-center px-4 py-3 text-sm text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400">
        Not now, just my calendar
      </Link>
    </>
  );
}

function Places({ list, unit, today, onPick }: { list: PlaceOption[]; unit: "km" | "mi"; today: string; onPick: (p: PlaceOption) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {list.map((p) => {
        const when = eventWhen(p.eventOn, today);
        const facts = p.eventUrl
          ? [p.place.split(",").slice(-2).join(",").trim(), when, p.races.length > 0 ? p.races.map(raceName).join(", ").toLowerCase() : CATEGORY_LABEL[p.category]]
          : [CATEGORY_LABEL[p.category], adventureBasics(p, unit).replace(" · ", ", ")];
        return (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onPick(p)}
              className="flex min-h-14 w-full flex-col rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-left hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-zinc-500"
            >
              <span className="font-medium">{p.name}</span>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">{[...facts, p.done ? "done before" : ""].filter(Boolean).join(", ")}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
