"use client";

// ---------------------------------------------------------------------------
// The mission planner: what it is, where you are now, your week, when and where you start,
// who's with you. Only the first needs an answer. Everything it suggests can be changed or
// unticked before it reaches the calendar. Rules: lib/domain/mission.ts, races.ts and
// finish-line.ts. What's filled in survives the page reloading (lib/ui/page-draft.ts).
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { logLevelResult } from "@/app/actions/levels";
import { createMission, shareMission, type FirstUp } from "@/app/actions/missions";
import { BackButton } from "@/app/_components/back-button";
import { ShareLinkButton } from "@/app/_components/share-link";
import { ShareWith, type Friend } from "@/app/_components/share-with";
import type { AdventureCategory } from "@/lib/domain/adventures";
import type { CardioType } from "@/lib/domain/cardio";
import type { City } from "@/lib/domain/city";
import { besideName, doesEach, finishLine, inCapitals, isDated, minutesIn, practiceOf, sayFinish } from "@/lib/domain/finish-line";
import {
  addDays,
  byWeek,
  cautions,
  climbNote,
  falls,
  firstOf,
  goalDay,
  goalOfAdventure,
  goalOfText,
  isEndurance,
  legSize,
  longDays,
  metersPer,
  onDays,
  readyOn,
  sayDistance,
  sayMinutes,
  saySize,
  START_CHOICES,
  TRI_LEGS,
  weekFor,
  WHOLE_WEEK,
  withMinutes,
  type Caution,
  type Goal,
  type Leg,
  type PlanItem,
  type MissionKind,
  type Size,
} from "@/lib/domain/mission";
import { findPlaces, foundAny } from "@/lib/domain/find-places";
import { eventWhen, raceInWords, raceName, siteName, TRI_KEYS, type RaceKey } from "@/lib/domain/races";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";
import { pageDraft } from "@/lib/ui/page-draft";
import { scrollToTop } from "@/lib/ui/scroll-to-top";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import type { DayOfWeek } from "@/lib/validators/rhythm";

import { Climb } from "../climb";
import { DayPicker } from "../day-picker";
import { WhenAndWhere } from "./first-up";
import { FinishLineQuestion, KindOf } from "./finish-line";
import { GoalStep } from "./goal-step";
import { Minutes } from "./minutes";
import { choice, field, primary, quiet } from "./styles";

export type PlaceOption = {
  id: string;
  name: string;
  category: AdventureCategory;
  place: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  elevationGainM: number | null;
  estDurationMinutes: number | null;
  /** An official race: its website, next day and distances. */
  eventUrl: string | null;
  eventOn: string | null;
  races: RaceKey[];
  /** A hiking trail that's good to run. */
  goodRun: boolean;
  done: boolean;
  /** Certificates it takes that they don't have. */
  needs: string[];
};

/** In their own words, and what those say it is. */
type Said = { words: string; goal: Goal };
/** `race` = which distance, at a race that has several. `finish` = their finish line: null = none,
 *  missing = not answered, which is fine when the goal says it. */
type Mission = { name: string; place: PlaceOption | null; race: RaceKey | null; goal: Goal; said: Said | null; finish?: string | null };
type Item = PlanItem & { on: boolean; keep?: DayOfWeek };
type Step = "goal" | "start" | "week" | "first" | "friend";
/** What comes back after a reload. Raise the number below when this changes. */
type Draft = {
  text: string;
  mission: Mission | null;
  step: Step;
  from: Partial<Record<CardioType, Size | null>>;
  far: string;
  picked?: string | null;
  items: Item[];
  counting: string[];
  made: { id: string; first: FirstUp[] } | null;
};
const draft = pageDraft<Draft>("mission-planner", 2);
const never = () => () => {};
const ONE: Record<CardioType, string> = { hike: "hike or walk", run: "run", bike: "ride", swim: "swim", ski: "ski" };

const say = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const isSize = (a: Size | null | undefined, b: Size | null) => !!a && !!b && a.distanceM === b.distanceM && a.climbM === b.climbM;
const sameSize = (a: Size | null, b: Size | null) => a === b || isSize(a, b);
/** What the finish line says about how far: "Run a 5K", or just "8 miles" when it's a run. */
const sizedBy = (finish: string | null | undefined, kind: MissionKind): Goal | null =>
  finish ? ([goalOfText(finish), goalOfText(finish, kind)].find((g) => g.size) ?? null) : null;
function fromWords(said: string, is?: Goal, finish?: string | null): Mission {
  const words = inCapitals(said);
  const goal = is ?? goalOfText(words);
  const end = finish?.trim();
  // "Study 20 minutes a day" is the week. Where it gets them is the goal.
  const name = end && doesEach(words, goal.kind) ? end.charAt(0).toUpperCase() + end.slice(1) : words;
  // "Get fit", and a 5K to get to: that's a run to build up to.
  return { name, place: null, race: null, goal: sizedBy(finish, goal.kind) ?? goal, said: { words, goal }, finish };
}
function fromPlace(p: PlaceOption, wanted: RaceKey | null): Mission {
  const race = wanted && p.races.includes(wanted) ? wanted : p.races.length === 1 ? p.races[0] : null;
  // The Chicago Marathon's own name says which one it is; the half that same day doesn't.
  const says = !race || p.races.length < 2 || p.name.toLowerCase().includes(raceName(race).toLowerCase());
  return { name: (says ? p.name : `${p.name} (${raceInWords(race)})`).slice(0, 120), place: p, race, goal: goalOfAdventure(p, race), said: null };
}
const itemsFor = (m: Mission): Item[] =>
  weekFor(m.goal, m.place?.needs, m.place?.eventUrl ? { name: m.place.name, url: m.place.eventUrl } : null).map((i) => ({
    ...i,
    name: m.said && i.key === "main" ? (doesEach(m.said.words, m.said.goal.kind) ?? (m.goal.kind === "learn" ? practiceOf(m.said.words) : i.name)) : i.name,
    // "Study 45 minutes a day": then that's how long.
    minutes: (i.key === "main" && i.minutes && m.said && minutesIn(m.said.words)) || i.minutes,
    on: !i.extra,
    keep: i.long ? i.days[0] : undefined,
  }));

type Props = Omit<Parameters<typeof Steps>[0], "again">;

export function Planner(props: Props) {
  // The page reloaded under them: back to where they were. Only the browser knows, so it's
  // right after the first paint.
  const again = useSyncExternalStore(never, draft.found, () => null);
  useEffect(() => draft.forget, []);
  return <Steps key={again ? "again" : "new"} {...props} again={again} />;
}

function Steps({
  places,
  initialCity,
  known,
  friends,
  existing,
  today,
  initialAdventure,
  initialGoal,
  initialText,
  initialDate,
  from: cameFrom,
  again,
}: {
  places: PlaceOption[];
  initialCity: City | null;
  /** Their biggest recent one of each kind. */
  known: Record<string, Size | null>;
  friends: Friend[];
  existing: Array<{ id: string; name: string; often: string }>;
  today: string;
  initialAdventure: string | null;
  initialGoal: string;
  /** Typed on Adventures: shows what fits it, or goes straight on when nothing does. */
  initialText: string;
  /** The day a friend is doing it. */
  initialDate: string | null;
  /** Where the back arrow goes. */
  from: { href: string; label: string } | null;
  again: Draft | null;
}) {
  const router = useRouter();
  const unit = useDistanceUnit();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState(initialCity);
  const [text, setText] = useState(again?.text ?? initialText);
  /** What they came in with, so the first question was answered somewhere else. */
  const [opened] = useState<Mission | null>(() => {
    const p = places.find((x) => x.id === initialAdventure);
    if (p) return fromPlace(p, null);
    if (initialGoal) return fromWords(initialGoal);
    return initialText && !foundAny(findPlaces(places, initialText, initialCity, today)) ? fromWords(initialText) : null;
  });
  const [mission, setMission] = useState<Mission | null>(again ? again.mission : opened);
  const [step, show] = useState<Step>(again?.step ?? (mission ? "start" : "goal"));
  /** When Next was pressed. */
  const nextAt = useRef(0);
  const setStep = (s: Step) => {
    show(s);
    scrollToTop();
  };
  /** The longest of each sport they've done. Missing = not answered yet; null = none so far. */
  const [from, setFrom] = useState<Partial<Record<CardioType, Size | null>>>(
    () => again?.from ?? Object.fromEntries(Object.entries(known).filter(([, s]) => s !== null))
  );
  const [far, setFar] = useState(again?.far ?? "");
  /** undefined = the date we suggest. */
  const [picked, setPicked] = useState<string | null | undefined>(again ? again.picked : (initialDate ?? undefined));
  const [items, setItems] = useState<Item[]>(() => again?.items ?? (mission ? itemsFor(mission) : []));
  /** Just picked, and not recommended: said once, then left to them. */
  const [warn, setWarn] = useState<{ caution: Caution; undo: () => void } | null>(null);
  const [counting, setCounting] = useState<string[]>(again?.counting ?? []);
  const [made, setMade] = useState<{ id: string; first: FirstUp[] } | null>(again?.made ?? null);
  useEffect(() => draft.keep({ text, mission, step, from, far, picked, items, counting, made }), [text, mission, step, from, far, picked, items, counting, made]);
  // After six there isn't much of today left.
  const [start] = useState(() => (new Date().getHours() < 18 ? today : addDays(today, 1)));

  function choose(m: Mission) {
    setMission(m);
    setFar("");
    setPicked(undefined);
    setItems(itemsFor(m));
    setError(null);
    setStep("start");
  }
  const change = (next: Mission) => {
    setMission(next);
    setItems(itemsFor(next));
  };
  const changeGoal = (goal: Goal) => mission?.said && change(fromWords(mission.said.words, goal, mission.finish));
  const changeFinish = (finish: string | null | undefined) => {
    if (!mission) return;
    const next = mission.said ? fromWords(mission.said.words, mission.said.goal, finish) : { ...mission, finish };
    // The week only starts over when it's for something else now.
    if (next.goal.kind === mission.goal.kind && sameSize(next.goal.size, mission.goal.size)) setMission(next);
    else change(next);
  };

  const back = () => (step === "week" ? setStep("start") : setStep("goal"));

  // ---- 1. What is it ----
  if (step === "goal" || !mission)
    return (
      <GoalStep
        places={places}
        city={city}
        onCity={setCity}
        text={text}
        onText={setText}
        unit={unit}
        today={today}
        back={cameFrom}
        onSay={(said) => choose(fromWords(said))}
        onPick={(p, race) => choose(fromPlace(p, race))}
      />
    );

  const { goal, place, said, finish } = mission;
  const size = goal.size;
  // What gets longer week by week: one thing, or a triathlon's three.
  const sports: Array<{ leg: Leg | null; kind: CardioType; size: Size }> = goal.tri
    ? TRI_LEGS.map((leg) => ({ leg, kind: leg, size: legSize(goal.tri!, leg) }))
    : isEndurance(goal.kind) && size
      ? [{ leg: null, kind: goal.kind, size }]
      : [];
  const growing = sports.length > 0;
  const itemOf = (leg: Leg | null) => items.find((i) => i.long && (i.leg ?? null) === leg);
  // From their words alone, so what's offered stays put while they answer.
  const inWords = said && goalOfText(said.words, said.goal.kind);
  const line = finishLine(said?.words ?? mission.name, inWords ?? goal, unit, place && { race: place.eventUrl !== null || place.races.length > 0 });
  const keepsGoing = finish === null;
  const finishSaid = keepsGoing || (finish === undefined ? line.said !== null : finish.trim() !== "");
  const answered = finishSaid && sports.every((s) => from[s.kind] !== undefined);
  const dated = said !== null && isDated(said.words);
  const end = besideName(mission.name, finish);
  const day = goalDay({ name: mission.name, finish: end, adventure: place !== null, ...goal });
  const firstOn = (leg: Leg | null) => firstOf(start, itemOf(leg)?.days ?? ["sat"]);
  const ready = growing && answered ? sports.map((s) => readyOn(s.kind, s.size, from[s.kind] ?? null, firstOn(s.leg))).sort().pop()! : null;
  const lastDay = addDays(today, growing ? 371 : 3650);
  // A race's own day, unless that's behind us or too far off to plan.
  const raceDay = place?.eventOn && place.eventOn > start && place.eventOn <= lastDay ? place.eventOn : null;
  // A goal with no day of its own gets one suggested. An exam or an outing has its own: they say.
  const ownDay = !growing && (place !== null || dated);
  const suggested = raceDay ?? ready ?? (growing || ownDay ? null : addDays(today, /\bmonth\b/i.test(finish ?? "") ? 30 : 91));
  const target = keepsGoing ? null : picked === undefined ? suggested : picked;
  const needsDay = ownDay && !keepsGoing && picked === undefined && !raceDay;
  const past = target !== null && target <= start;
  const parts = sports.map((s) => {
    const weeks = target && !past ? longDays(s.kind, s.size, from[s.kind] ?? null, firstOn(s.leg), target) : [];
    return { ...s, weeks, reach: Math.max(0, ...weeks.map((d) => d.share)) };
  });
  const tooSoon = growing && target !== null && !past && parts.some((p) => falls(p.weeks));
  const share = Math.round(Math.min(...parts.map((p) => p.reach), 1) * 20) * 5;
  const pickDistance = (place?.races.length ?? 0) > 1;
  const usually = place && !raceDay ? eventWhen(place.eventOn, today) : null;

  // ---- 2. Where they are now ----
  if (step === "start") {
    const later = [
      ["In a month", addDays(today, 30)],
      ["In 3 months", addDays(today, 91)],
      ["In 6 months", addDays(today, 182)],
      ["No date yet", null],
    ] as const;
    return (
      <>
        {cameFrom && opened ? <BackButton {...cameFrom} /> : <BackButton label="Back" onClick={back} />}
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{said?.words ?? mission.name}</h1>
          {place && size && isEndurance(goal.kind) && (
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              {saySize(goal.kind, size, unit)}
              {(place.estDurationMinutes ?? 0) > 1440 ? " a day" : ""}
            </p>
          )}
          {goal.tri && (
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              {TRI_LEGS.map((leg) => `${sayDistance(leg, legSize(goal.tri!, leg).distanceM, unit)} ${ONE[leg]}`).join(", ")}
            </p>
          )}
        </div>

        {said && <KindOf key={said.words} kind={said.goal.kind} onChange={(kind) => change(fromWords(said.words, goalOfText(said.words, kind)))} />}

        {(pickDistance || (goal.kind === "triathlon" && !place)) && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-medium">Which distance?</legend>
            <div className="flex flex-wrap gap-2">
              {(place ? place.races : TRI_KEYS).map((k) => {
                const on = place ? mission.race === k : goal.tri === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => (place ? change({ ...fromPlace(place, k), finish }) : changeGoal({ kind: "triathlon", size: null, tri: k as (typeof TRI_KEYS)[number] }))}
                    className={choice(on)}
                  >
                    {raceName(k)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <FinishLineQuestion key={said?.goal.kind ?? "place"} line={line} value={finish} onChange={changeFinish} />

        {inWords && !inWords.size && isEndurance(goal.kind) && finishSaid && !keepsGoing && !sizedBy(finish, goal.kind) && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">How far is it, if you know?</span>
            <span className="flex items-center gap-2">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={far || (size ? Math.round((size.distanceM / metersPer(goal.kind, unit)) * 10) / 10 : "")}
                onChange={(e) => {
                  setFar(e.target.value);
                  const m = Number(e.target.value) * metersPer(goal.kind, unit);
                  changeGoal({ kind: goal.kind, size: m >= 50 && m <= 500_000 ? { distanceM: m, climbM: size?.climbM ?? 0 } : null });
                }}
                className={`${field} max-w-32`}
              />
              {goal.kind === "swim" ? (unit === "mi" ? "yards" : "meters") : unit === "mi" ? "miles" : "km"}
            </span>
          </label>
        )}

        {sports.map(({ kind }) => {
          const mine = known[kind] ?? null;
          const set = (s: Size | null) => setFrom((f) => ({ ...f, [kind]: s }));
          return (
            <fieldset key={kind} className="flex flex-col gap-2">
              <legend className="mb-2 font-medium">What&rsquo;s the longest {ONE[kind]} you&rsquo;ve done lately?</legend>
              <div className="flex flex-wrap gap-2">
                {mine && (
                  <button type="button" aria-pressed={isSize(from[kind], mine)} onClick={() => set(mine)} className={choice(isSize(from[kind], mine))}>
                    {saySize(kind, mine, unit)}
                  </button>
                )}
                <button type="button" aria-pressed={from[kind] === null} onClick={() => set(null)} className={choice(from[kind] === null)}>
                  None yet
                </button>
                {START_CHOICES[kind]
                  .filter((s) => !isSize(s, mine))
                  .map((s) => (
                    <button key={s.distanceM} type="button" aria-pressed={isSize(from[kind], s)} onClick={() => set(s)} className={choice(isSize(from[kind], s))}>
                      {saySize(kind, s, unit)}
                    </button>
                  ))}
              </div>
            </fieldset>
          );
        })}

        {answered && !keepsGoing && (
          <section className="flex flex-col gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <h2 className="text-xl font-semibold tracking-tight">{growing || place ? "When do you want to do this?" : dated ? "When is it?" : "By when?"}</h2>
            {place?.eventUrl && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {raceDay ? `Race day is ${say(raceDay)}. ` : usually ? `It's ${usually}. ` : ""}
                Check it on{" "}
                <a href={place.eventUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-medium underline underline-offset-2">
                  {siteName(place.eventUrl)}
                </a>
                .
              </p>
            )}
            {!growing && (
              <div className="flex flex-wrap gap-2">
                {later.map(([label, d]) => (
                  <button key={label} type="button" aria-pressed={target === d && !needsDay} onClick={() => setPicked(d)} className={choice(target === d && !needsDay)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            {!growing && <span className="text-sm text-zinc-600 dark:text-zinc-400">Or pick the day:</span>}
            <input
              type="date"
              value={target ?? ""}
              min={addDays(start, 1)}
              max={lastDay}
              onChange={(e) => setPicked(e.target.value || (growing ? undefined : null))}
              aria-label="The date"
              aria-invalid={past}
              aria-describedby={past ? "past-date" : undefined}
              className={`${field} max-w-56 ${past ? "border-red-600 text-red-700 dark:border-red-500 dark:text-red-400" : ""}`}
            />
            {past ? (
              <p id="past-date" role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
                {target < today ? "That day has already passed." : "That's too soon to get ready for."} Pick one from {say(addDays(start, 1))} on.
              </p>
            ) : (
              ready && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {tooSoon
                    ? `Adding a little each week gets you to about ${share}% of it by then. By ${say(ready)} you'd be ready.`
                    : target === ready
                      ? "The first day you'd be ready, adding a little each week."
                      : "Plenty of time to build up to it."}
                </p>
              )
            )}
            {(tooSoon || past) && ready && (
              <button type="button" onClick={() => setPicked(ready)} className={`${choice(false)} self-start`}>
                Use {say(ready)}
              </button>
            )}
          </section>
        )}

        <button type="button" disabled={!answered || past || needsDay || (pickDistance && !mission.race)} onClick={(e) => {
            nextAt.current = e.timeStamp;
            setStep("week");
          }}
          className={primary}
        >
          Next
        </button>
      </>
    );
  }

  const calendar = made?.first[0] ? `/?view=day&date=${made.first[0].date}&new=${made.first[0].activityId}` : "/";

  // ---- 4. When and where the first one happens ----
  if (step === "first" && made) return <WhenAndWhere first={made.first} today={today} onDone={() => setStep("friend")} />;

  // ---- 5. Who with ----
  if (step === "friend" && made)
    return (
      <>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">It&rsquo;s on your calendar</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">Choose an accountability buddy who can see your progress and motivate you to finish.</p>
        </div>
        {friends.length > 0 ? <ShareWith friends={friends} shared={[]} onShare={(id) => shareMission(made.id, id)} /> : null}
        <ShareLinkButton kind="mission" refId={made.id} className={quiet}>
          {friends.length > 0 ? "Ask someone who isn’t on Mission" : "Ask a friend"}
        </ShareLinkButton>
        {friends.length === 0 && (
          <Link href="/friends" className="min-h-11 self-center px-4 py-2 text-sm font-medium underline underline-offset-2">
            Find someone who’s already here
          </Link>
        )}
        <button type="button" onClick={() => router.push(calendar)} className={primary}>
          See my calendar
        </button>
        <Link href={`/mission?id=${made.id}`} className="min-h-11 self-center px-4 py-3 text-sm font-medium underline underline-offset-2">
          See the whole plan
        </Link>
      </>
    );

  // ---- 3. The week ----
  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const usable = items.filter((i) => i.on && i.name.trim());
  const warnings = cautions(goal.kind, usable);
  const setDays = (item: Item, days: DayOfWeek[]) => {
    update(item.key, { days });
    const next = cautions(goal.kind, usable.map((i) => (i.key === item.key ? { ...i, days } : i)));
    // Only when this tap made it so, not when they take a day off again.
    const fresh = [item.key, WHOLE_WEEK].find((k) => next[k] && (next[k].days.length > (warnings[k]?.days.length ?? 0) || !warnings[k]));
    if (fresh && days.length > item.days.length) setWarn({ caution: next[fresh], undo: () => update(item.key, { days: item.days }) });
  };

  function save() {
    if (!mission) return;
    setError(null);
    startTransition(async () => {
      const r = await createMission({
        name: mission.name,
        finish: finish?.trim() || null,
        adventureId: place?.id ?? null,
        kind: goal.kind,
        size,
        from: isEndurance(goal.kind) ? (from[goal.kind] ?? null) : null,
        tri: goal.tri ?? null,
        legFrom: goal.tri ? Object.fromEntries(TRI_LEGS.map((leg) => [leg, from[leg] ?? null])) : {},
        target,
        unit,
        start,
        items: usable.map((i) => ({ name: withMinutes(i.name.trim(), i.minutes), notes: i.notes ?? "", days: i.days, long: !!i.long, leg: i.leg })),
        counting,
      }).catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      if ("error" in r) return setError(r.error);
      // Before anything else: this answer can be the one that reloads the page.
      setMade(r);
      setStep(r.first.length > 0 ? "first" : "friend");
      // Their answer is also where their levels start. A run needs a time for that; a hike or ride doesn't.
      for (const { kind } of sports) {
        const did = from[kind];
        if (did && !known[kind] && (kind === "hike" || kind === "bike"))
          await logLevelResult({ kind, date: today, distanceM: did.distanceM, climbM: did.climbM, timeSec: null, packKg: null, estimated: true }).catch(() => null);
      }
    });
  }

  const single = parts.length === 1 && !parts[0].leg && itemOf(null)?.on ? parts[0] : null;
  return (
    <>
      <BackButton label="Back" onClick={back} />
      {/* The goal, then what they do for it: two things, so they're never taken for one. */}
      <div className="flex gap-2.5">
        <span aria-hidden className="text-lg leading-6 text-emerald-600 dark:text-emerald-500">⚑</span>
        <div className="min-w-0">
          <p className="font-medium">Goal: {mission.name}</p>
          {(end || target) && <p className="text-zinc-600 dark:text-zinc-400">{sayFinish(end, target && say(target).replaceAll(" ", "\u00a0"), day.onDay)}</p>}
        </div>
      </div>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Your week</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">What you’ll do to get there. Only a suggestion: change the names, how long and the days.</p>
      </div>
      {single && single.weeks.length > 1 && target && (
        <Climb
          days={byWeek(onDays(single.weeks, itemOf(null)!.days, target).map((d) => ({ date: d.date, share: d.share, done: false, missed: false })))}
          target={target}
          kind={single.kind}
          size={single.size}
          unit={unit}
          note={climbNote(single.kind, single.weeks, single.size, unit)}
        />
      )}
      <ul className="flex flex-col divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {items.map((i) => {
          const part = i.long ? parts.find((p) => p.leg === (i.leg ?? null)) : undefined;
          const much = i.on ? warnings[i.key] : undefined;
          return (
            <li key={i.key} className="flex gap-3 py-3">
              <input
                type="checkbox"
                checked={i.on}
                onChange={(e) => update(i.key, { on: e.target.checked })}
                aria-label={i.name || "Your own"}
                className="mt-3 h-5 w-5 shrink-0 accent-zinc-900 dark:accent-zinc-50"
              />
              <div className={`flex min-w-0 flex-1 flex-col gap-2 ${i.on ? "" : "opacity-60"}`}>
                <input
                  type="text"
                  value={i.name}
                  maxLength={120}
                  placeholder="What will you do?"
                  aria-label="Name"
                  enterKeyHint="done"
                  onChange={(e) => update(i.key, { name: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  className={`${field} font-medium`}
                />
                {!i.on && !!i.minutes && <p className="text-sm">{sayMinutes(i.minutes)}</p>}
                {i.on && i.minutes !== undefined && <Minutes of={i.name || "your own"} value={i.minutes} onChange={(minutes) => update(i.key, { minutes })} />}
                {i.on &&
                  (i.days.length > 0 ? (
                    <DayPicker days={i.days} red={much?.days} onChange={(d) => setDays(i, d)} />
                  ) : (
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">Once, tomorrow{i.key === "signup" && place?.eventUrl ? `, at ${siteName(place.eventUrl)}` : ""}</p>
                  ))}
                {much && <p className="text-sm font-medium text-red-700 dark:text-red-400">{much.title}</p>}
                {i.on && part && part !== single && part.weeks.length > 1 && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {sayDistance(part.kind, part.weeks[0].distanceM, unit)} the first time, up to {sayDistance(part.kind, Math.max(...part.weeks.map((d) => d.distanceM)), unit)}.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {warnings[WHOLE_WEEK] && <p className="-mt-3 text-sm font-medium text-red-700 dark:text-red-400">{warnings[WHOLE_WEEK].title}</p>}
      <button
        type="button"
        onClick={() => setItems((l) => [...l, { key: `own${l.length}`, name: "", minutes: 0, days: ["mon", "wed", "fri"], on: true }])}
        className={`${choice(false)} self-start`}
      >
        + Add your own
      </button>
      {goal.kind !== "learn" && goal.kind !== "other" && goal.kind !== "dive" && goal.kind !== "skydive" && (
        <Link
          href={`/levels/workout/new?${new URLSearchParams({ name: mission.name, ...(place ? { adventure: place.id } : {}), ...(target ? { date: target } : {}) })}`}
          className={`${quiet} flex items-center justify-between gap-3 py-2 text-left`}
        >
          <span>
            Make it a full workout plan
            <span className="block text-sm font-normal text-zinc-600 dark:text-zinc-400">With exercises, sets, rest and easier weeks</span>
          </span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-5 w-5 shrink-0">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
      )}
      {existing.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Something I already do counts too</summary>
          <ul className="flex flex-col">
            {existing.map((a) => (
              <li key={a.id}>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={counting.includes(a.id)}
                    onChange={(e) => setCounting((c) => (e.target.checked ? [...c, a.id] : c.filter((x) => x !== a.id)))}
                    className="h-5 w-5 shrink-0 accent-zinc-900 dark:accent-zinc-50"
                  />
                  <span className="min-w-0 flex-1 truncate">{a.name}</span>
                  <span className="shrink-0 text-zinc-500">{a.often}</span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={pending || usable.length + counting.length === 0}
        // Not the second half of a double tap on Next, which can be in this same spot.
        onClick={(e) => e.timeStamp - nextAt.current > 500 && save()}
        className={primary}
      >
        {pending ? "Adding…" : "Put it on my calendar"}
      </button>
      {warn && (
        <Warning
          caution={warn.caution}
          onKeep={() => setWarn(null)}
          onUndo={() => {
            warn.undo();
            setWarn(null);
          }}
        />
      )}
    </>
  );
}

/** Not recommended, and why. Theirs to keep. */
function Warning({ caution, onKeep, onUndo }: { caution: Caution; onKeep: () => void; onUndo: () => void }) {
  useBodyScrollLock();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onKeep}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="warning-title"
        aria-describedby="warning-why"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-950"
      >
        <h2 id="warning-title" className="text-xl font-semibold tracking-tight">
          {caution.title}
        </h2>
        <p id="warning-why" className="text-zinc-600 dark:text-zinc-400">
          {caution.why}
        </p>
        <button type="button" autoFocus onClick={onUndo} className={primary}>
          Undo
        </button>
        <button type="button" onClick={onKeep} className={quiet}>
          Keep it anyway
        </button>
      </div>
    </div>
  );
}
