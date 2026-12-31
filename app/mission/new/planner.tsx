"use client";

// ---------------------------------------------------------------------------
// The mission planner: what it is, where you are now, your week, who's with you.
// Four short screens; only the first needs an answer. Everything it suggests can be
// changed or unticked before it reaches the calendar. Rules: lib/domain/mission.ts.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { logLevelResult } from "@/app/actions/levels";
import { createMission } from "@/app/actions/missions";
import { BackButton } from "@/app/_components/back-button";
import { CityPicker } from "@/app/_components/city-picker";
import { adventureBasics, CATEGORY_LABEL, haversineKm, type AdventureCategory } from "@/lib/domain/adventures";
import { M_PER_MI, M_PER_YD, type CardioType } from "@/lib/domain/cardio";
import { shortCity, type City } from "@/lib/domain/city";
import {
  addDays,
  falls,
  goalOfAdventure,
  goalOfText,
  isEndurance,
  longDays,
  nextWeekday,
  pickNearby,
  readyOn,
  sayDistance,
  saySize,
  START_CHOICES,
  weekFor,
  type Goal,
  type MissionKind,
  type PlanItem,
  type Size,
} from "@/lib/domain/mission";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import type { DayOfWeek } from "@/lib/validators/rhythm";

import { Climb } from "../climb";
import { DayPicker } from "../day-picker";
import { ShareLinkButton } from "@/app/_components/share-link";

import { ShareWith, type Friend } from "../share-with";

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
  done: boolean;
  /** Certificates it takes that they don't have. */
  needs: string[];
};

type Mission = { name: string; place: PlaceOption | null; goal: Goal };
type Item = PlanItem & { on: boolean };
type Step = "goal" | "start" | "week" | "friend";

const KINDS: Array<[MissionKind, string]> = [
  ["hike", "Hiking or walking"],
  ["run", "Running"],
  ["bike", "Biking"],
  ["swim", "Swimming"],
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
/** Words that say what kind of thing it is, not which one. */
const GENERIC = new Set(
  "hike hiking climb climbing run running ride biking bike swim swimming ski skiing walk walking paddle surf dive learn get the and with for first all half full marathon mile miles mount mountain trail lake peak river point ridge loop creek pass day days week month year my our from into over under".split(" ")
);
const ONE: Record<CardioType, string> = { hike: "hike or walk", run: "run", bike: "ride", swim: "swim", ski: "ski" };

const primary =
  "min-h-12 rounded-lg bg-zinc-900 px-6 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const field =
  "min-h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";
const choice = (on: boolean) =>
  `min-h-11 rounded-lg border px-4 py-2 text-left text-sm font-medium ${
    on
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
  }`;
const say = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const sameSize = (a: Size | null | undefined, b: Size | null) => !!a && !!b && a.distanceM === b.distanceM && a.climbM === b.climbM;
const fromPlace = (p: PlaceOption): Mission => ({ name: p.name, place: p, goal: goalOfAdventure(p) });
const itemsFor = (m: Mission): Item[] => weekFor(m.goal, m.place?.needs).map((i) => ({ ...i, on: !i.extra }));

export function Planner({
  places,
  initialCity,
  known,
  friends,
  existing,
  today,
  initialAdventure,
  initialGoal,
  initialDate,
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
  /** The day a friend is doing it. */
  initialDate: string | null;
}) {
  const router = useRouter();
  const unit = useDistanceUnit();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState(initialCity);
  const [text, setText] = useState("");
  const [mission, setMission] = useState<Mission | null>(() => {
    const p = places.find((x) => x.id === initialAdventure);
    return p ? fromPlace(p) : initialGoal ? { name: initialGoal, place: null, goal: goalOfText(initialGoal) } : null;
  });
  const [step, setStep] = useState<Step>(mission ? "start" : "goal");
  const kind = mission?.goal.kind ?? "other";
  // undefined = not answered yet; null = none so far.
  const [from, setFrom] = useState<Size | null | undefined>(() => known[kind] ?? undefined);
  const [far, setFar] = useState("");
  /** undefined = the date we suggest. */
  const [picked, setPicked] = useState<string | null | undefined>(initialDate ?? undefined);
  const [items, setItems] = useState<Item[]>(() => (mission ? itemsFor(mission) : []));
  const [counting, setCounting] = useState<string[]>([]);
  const [madeId, setMadeId] = useState<string | null>(null);
  // After six there isn't much of today left.
  const [start] = useState(() => (new Date().getHours() < 18 ? today : addDays(today, 1)));

  const nearby = useMemo(() => (city ? pickNearby(places, city) : []), [places, city]);
  const matches = useMemo(() => {
    const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !GENERIC.has(w));
    if (words.length === 0) return [];
    const hits = (s: string) => words.filter((w) => s.toLowerCase().includes(w)).length;
    return places
      .map((p) => ({ p, name: hits(p.name), away: city ? haversineKm(city, p) : 0, score: hits(p.name) * 2 + hits(p.place) }))
      .filter((x) => x.name > 0)
      .sort((a, b) => b.score - a.score || a.away - b.away)
      .slice(0, 4)
      .map((x) => x.p);
  }, [places, text, city]);

  function choose(m: Mission) {
    setMission(m);
    setFrom(known[m.goal.kind] ?? undefined);
    setFar("");
    setPicked(undefined);
    setItems(itemsFor(m));
    setError(null);
    setStep("start");
  }
  const changeGoal = (goal: Goal) => {
    if (!mission) return;
    const next = { ...mission, goal };
    setMission(next);
    setItems(itemsFor(next));
    if (goal.kind !== mission.goal.kind) setFrom(known[goal.kind] ?? undefined);
  };

  const back = () => (step === "week" ? setStep("start") : setStep("goal"));

  // ---- 1. What is it ----
  if (step === "goal" || !mission)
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
            const said = text.trim();
            const name = said.charAt(0).toUpperCase() + said.slice(1);
            if (name) choose({ name, place: null, goal: goalOfText(name) });
          }}
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={120}
            placeholder="Run a half marathon, learn Spanish…"
            aria-label="What you're getting ready for"
            className={field}
          />
          {matches.length > 0 && <Places list={matches} unit={unit} onPick={(p) => choose(fromPlace(p))} />}
          <button type="submit" disabled={!text.trim()} className={primary}>
            Next
          </button>
        </form>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{city ? `Or something near ${shortCity(city)}` : "Or something near you"}</h2>
          {city ? (
            nearby.length > 0 ? (
              <Places list={nearby} unit={unit} onPick={(p) => choose(fromPlace(p))} />
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing in the list close to {shortCity(city)} yet.</p>
            )
          ) : (
            <CityPicker city={null} onChange={setCity} bare />
          )}
          <Link href="/adventures" className="self-start text-sm font-medium underline underline-offset-2">
            See all {places.length} adventures
          </Link>
        </section>
        <Link href="/" className="min-h-11 self-center px-4 py-3 text-sm text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400">
          Not now, just my calendar
        </Link>
      </>
    );

  const { goal } = mission;
  const size = goal.size;
  const growing = isEndurance(goal.kind) && size !== null;
  const longItem = items.find((i) => i.long);
  const firstLong = nextWeekday(start, longItem?.days[0] ?? "sat");
  const answered = !growing || from !== undefined;
  const ready = growing && isEndurance(goal.kind) && from !== undefined ? readyOn(goal.kind, size, from, firstLong) : null;
  const target = picked === undefined ? ready : picked;
  const days = growing && isEndurance(goal.kind) && target ? longDays(goal.kind, size, from ?? null, firstLong, target) : [];
  const tooSoon = growing && target !== null && falls(days);
  const share = Math.round(Math.max(0, ...days.map((d) => d.share)) * 20) * 5;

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
        <BackButton label="Back" onClick={back} />
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{mission.name}</h1>
          {mission.place && size && isEndurance(goal.kind) && (
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              {saySize(goal.kind, size, unit)}
              {(mission.place.estDurationMinutes ?? 0) > 1440 ? " a day" : ""}
            </p>
          )}
        </div>

        {!mission.place && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">What kind of thing is it?</span>
            <select value={goal.kind} onChange={(e) => changeGoal({ kind: e.target.value as MissionKind, size: null })} className={field}>
              {KINDS.map(([k, name]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}

        {isEndurance(goal.kind) && !mission.place?.distanceKm && (
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">How far do you want to go?</span>
            <span className="flex items-center gap-2">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={far || (size ? Math.round((size.distanceM / perUnit(goal.kind, unit)) * 10) / 10 : "")}
                onChange={(e) => {
                  setFar(e.target.value);
                  const m = Number(e.target.value) * perUnit(goal.kind, unit);
                  changeGoal({ kind: goal.kind, size: m >= 50 && m <= 500_000 ? { distanceM: m, climbM: size?.climbM ?? 0 } : null });
                }}
                className={`${field} max-w-32`}
              />
              {goal.kind === "swim" ? (unit === "mi" ? "yards" : "meters") : unit === "mi" ? "miles" : "km"}
            </span>
          </label>
        )}

        {growing && isEndurance(goal.kind) && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-medium">What&rsquo;s the longest {ONE[goal.kind]} you&rsquo;ve done lately?</legend>
            <div className="flex flex-wrap gap-2">
              {known[goal.kind] && (
                <button type="button" aria-pressed={sameSize(from, known[goal.kind])} onClick={() => setFrom(known[goal.kind])} className={choice(sameSize(from, known[goal.kind]))}>
                  {saySize(goal.kind, known[goal.kind]!, unit)}
                </button>
              )}
              <button type="button" aria-pressed={from === null} onClick={() => setFrom(null)} className={choice(from === null)}>
                None yet
              </button>
              {START_CHOICES[goal.kind]
                .filter((s) => !sameSize(s, known[goal.kind]))
                .map((s) => (
                  <button key={s.distanceM} type="button" aria-pressed={sameSize(from, s)} onClick={() => setFrom(s)} className={choice(sameSize(from, s))}>
                    {saySize(goal.kind as CardioType, s, unit)}
                  </button>
                ))}
            </div>
          </fieldset>
        )}

        {answered && (
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-medium">When?</h2>
            {!growing && (
              <div className="flex flex-wrap gap-2">
                {later.map(([label, d]) => (
                  <button key={label} type="button" aria-pressed={target === d && picked !== undefined} onClick={() => setPicked(d)} className={choice(target === d && picked !== undefined)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <input
              type="date"
              value={target ?? ""}
              min={addDays(start, 1)}
              max={addDays(today, growing ? 371 : 3650)}
              onChange={(e) => setPicked(e.target.value || (growing ? undefined : null))}
              aria-label="The date"
              className={`${field} max-w-56`}
            />
            {ready && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {tooSoon
                  ? `Adding a little each week gets you to about ${share}% of it by then. By ${say(ready)} you'd be ready.`
                  : target === ready
                    ? "The first day you'd be ready, adding a little each week."
                    : "Plenty of time to build up to it."}
              </p>
            )}
            {tooSoon && ready && (
              <button type="button" onClick={() => setPicked(undefined)} className={`${choice(false)} self-start`}>
                Use {say(ready)}
              </button>
            )}
          </section>
        )}

        <button type="button" disabled={!answered} onClick={() => setStep("week")} className={primary}>
          Next
        </button>
      </>
    );
  }

  // ---- 4. Who with ----
  if (step === "friend" && madeId)
    return (
      <>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">It&rsquo;s on your calendar</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">
            It&rsquo;s easier to keep going when someone can see it. Who should that be?
          </p>
        </div>
        {friends.length > 0 ? (
          <ShareWith missionId={madeId} friends={friends} shared={[]} />
        ) : null}
        <ShareLinkButton kind="mission" refId={madeId} className={`${choice(false)} min-h-12 text-center`}>
          {friends.length > 0 ? "Invite someone who isn’t on Mission" : "Invite a friend to do it with you"}
        </ShareLinkButton>
        {friends.length === 0 && (
          <Link href="/friends" className="min-h-11 self-center px-4 py-2 text-sm font-medium underline underline-offset-2">
            Find someone who’s already here
          </Link>
        )}
        <button type="button" onClick={() => router.push("/")} className={primary}>
          See my calendar
        </button>
        <Link href={`/mission?id=${madeId}`} className="min-h-11 self-center px-4 py-3 text-sm font-medium underline underline-offset-2">
          See the whole plan
        </Link>
      </>
    );

  // ---- 3. The week ----
  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const usable = items.filter((i) => i.on && i.name.trim());

  function save() {
    if (!mission) return;
    setError(null);
    startTransition(async () => {
      const r = await createMission({
        name: mission.name,
        adventureId: mission.place?.id ?? null,
        kind: goal.kind,
        size,
        from: from ?? null,
        target,
        unit,
        start,
        items: usable.map((i) => ({ name: i.name, notes: i.notes ?? "", days: i.days, long: !!i.long })),
        counting,
      }).catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      if ("error" in r) return setError(r.error);
      // Their answer is also where their levels start. A run needs a time for that; a hike or ride doesn't.
      if (from && !known[goal.kind] && (goal.kind === "hike" || goal.kind === "bike"))
        await logLevelResult({ kind: goal.kind, date: today, distanceM: from.distanceM, climbM: from.climbM, timeSec: null, packKg: null, estimated: true }).catch(() => null);
      setMadeId(r.id);
      setStep("friend");
      window.scrollTo(0, 0);
    });
  }

  return (
    <>
      <BackButton label="Back" onClick={back} />
      <h1 className="text-3xl font-semibold tracking-tight">Your week</h1>
      {longItem?.on && days.length > 1 && isEndurance(goal.kind) && target && (
        <Climb
          days={days.map((d) => ({ date: d.date, share: d.share, done: false, missed: false }))}
          target={target}
          first={sayDistance(goal.kind, days[0].distanceM, unit)}
          peak={sayDistance(goal.kind, Math.max(...days.map((d) => d.distanceM)), unit)}
          goal={saySize(goal.kind, size!, unit)}
        />
      )}
      <ul className="flex flex-col divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {items.map((i) => (
          <li key={i.key} className="flex gap-3 py-3">
            <input
              type="checkbox"
              checked={i.on}
              onChange={(e) => update(i.key, { on: e.target.checked })}
              aria-label={i.name || "Your own"}
              className="mt-2.5 h-5 w-5 shrink-0 accent-zinc-900 dark:accent-zinc-50"
            />
            <div className={`flex min-w-0 flex-1 flex-col gap-2 ${i.on ? "" : "opacity-60"}`}>
              <input
                type="text"
                value={i.name}
                maxLength={120}
                placeholder="What will you do?"
                aria-label="Name"
                onChange={(e) => update(i.key, { name: e.target.value })}
                className="min-h-10 w-full rounded-md border border-transparent bg-transparent text-base font-medium hover:border-zinc-300 focus:border-zinc-900 focus:outline-none dark:hover:border-zinc-700 dark:focus:border-zinc-50"
              />
              {i.on && (i.days.length > 0 ? <DayPicker days={i.days} one={i.long && growing} onChange={(d: DayOfWeek[]) => update(i.key, { days: d })} /> : <p className="text-sm text-zinc-600 dark:text-zinc-400">Once, tomorrow</p>)}
              {i.on && i.long && days.length > 1 && isEndurance(goal.kind) && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {sayDistance(goal.kind, days[0].distanceM, unit)} the first time, up to {sayDistance(goal.kind, Math.max(...days.map((d) => d.distanceM)), unit)}.
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setItems((l) => [...l, { key: `own${l.length}`, name: "", days: ["mon", "wed", "fri"], on: true }])}
        className={`${choice(false)} self-start`}
      >
        + Add your own
      </button>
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
      <button type="button" disabled={pending || usable.length + counting.length === 0} onClick={save} className={primary}>
        {pending ? "Adding…" : "Put it on my calendar"}
      </button>
    </>
  );
}

const perUnit = (kind: MissionKind, unit: "km" | "mi") => (kind === "swim" ? (unit === "mi" ? M_PER_YD : 1) : unit === "mi" ? M_PER_MI : 1000);

function Places({ list, unit, onPick }: { list: PlaceOption[]; unit: "km" | "mi"; onPick: (p: PlaceOption) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {list.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            onClick={() => onPick(p)}
            className="flex min-h-14 w-full flex-col rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-left hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-zinc-500"
          >
            <span className="font-medium">{p.name}</span>
            <span className="text-sm text-zinc-600 dark:text-zinc-400">
              {[CATEGORY_LABEL[p.category], adventureBasics(p, unit), p.done ? "done before" : ""].filter(Boolean).join(", ").replace(" · ", ", ")}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
