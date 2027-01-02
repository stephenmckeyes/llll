"use client";

// ---------------------------------------------------------------------------
// The workout guide, one question to a page: what to improve, where you are now, what it's
// for (one thing or several), how much time there is, the week itself, and how the weeks will go.
// Every workout comes filled in, and all of it can be changed. Only the first page needs an answer. Rules: lib/domain/workout-guide.ts
// (the week) and workout-growth.ts (how it changes). Survives a reload, like the goal planner.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";

import { BackButton } from "@/app/_components/back-button";
import { Check } from "@/app/_components/check";
import { browserUnits, draftOf, toWorkoutPlan, type WorkoutDraft } from "@/app/_components/exercise-editor";
import { startWorkoutPlan, type PlanGoal } from "@/app/actions/workout-plan";
import { LevelTitle } from "@/app/levels/coach-link";
import { SessionCard, WorkoutEditor } from "@/app/levels/workout-editor";
import { Places } from "@/app/mission/new/goal-step";
import type { PlaceOption } from "@/app/mission/new/planner";
import { choice, field, primary, quiet } from "@/app/mission/new/styles";
import type { CardioType } from "@/lib/domain/cardio";
import { shortCity, type City } from "@/lib/domain/city";
import { findPlaces } from "@/lib/domain/find-places";
import { inCapitals } from "@/lib/domain/finish-line";
import { addDays, daysBetween, goalOfAdventure, goalOfText, isEndurance, pickNearby, saySize, START_CHOICES, type Goal, type Size } from "@/lib/domain/mission";
import { DAY_NAMES } from "@/lib/domain/plan-text";
import { askedRace, type RaceKey } from "@/lib/domain/races";
import type { ScoredSet } from "@/lib/domain/strength";
import {
  AIMS,
  GEAR,
  LIFTED,
  MAX_AIMS,
  SPLITS,
  aimFor,
  aimsOfGoal,
  bodiesFor,
  hasLifting,
  moveTo,
  planWeek,
  putTheirs,
  restNotes,
  sayCoverage,
  slotsFor,
  type AimKey,
  type Gear,
  type Lifted,
  type Split,
} from "@/lib/domain/workout-guide";
import { LIFT_TEST, LIFT_TESTS, MAX_GOALS, firstMonday, readiness, withGoals, type Grow, type LiftTest, type PlanAim } from "@/lib/domain/workout-growth";
import { exerciseLines, kindOf, mondayOf, sessionName, type Session, type WorkoutPlan } from "@/lib/domain/workout-plan";
import { roadOf, type Stage } from "@/lib/domain/workout-road";
import { WORKOUT_PROMPT, readWorkouts } from "@/lib/domain/workout-text";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";
import { pageDraft } from "@/lib/ui/page-draft";
import { dropPlanSeed, planSeed } from "@/lib/ui/plan-seed";
import { scrollToTop } from "@/lib/ui/scroll-to-top";

export type MyGoal = { id: string; name: string; date: string; goal: Goal; /** What they already do for it each week. */ weekly: Array<{ id: string; name: string }> };
/** `id` = one they already have. */
type Chosen = { id?: string; name: string; placeId: string | null; goal: Goal; date: string };
type Step = "aims" | "now" | "goal" | "time" | "week" | "road" | "paste" | "hand";
const STEPS: Step[] = ["aims", "now", "goal", "time", "week", "road"];
/** What comes back after a reload. Raise the number below when this changes. */
type Draft = {
  step: Step;
  aims: AimKey[];
  from: Partial<Record<CardioType, Size | null>>;
  /** The sports asked about so far: a goal can bring a new one. */
  asked: CardioType[];
  cardio: CardioType;
  lifted: Lifted;
  gear: Gear;
  test: boolean;
  liftTest: LiftTest;
  text: string;
  /** What it's for, in the order they were picked. */
  chosen: Chosen[];
  /** Looking for one more. */
  adding: boolean;
  days: number;
  perDay: number;
  minutes: number;
  split: Split;
  week: Session[] | null;
  grow: boolean;
  replace: boolean;
  pasted: Session[];
};
const draft = pageDraft<Draft>("workout-guide", 2);
const never = () => () => {};

const ONE: Record<CardioType, string> = { hike: "hike or walk", run: "run", bike: "ride", swim: "swim", ski: "ski" };
const CARDIO: Array<[CardioType, string]> = [["hike", "Walking"], ["run", "Running"], ["bike", "Cycling"], ["swim", "Swimming"], ["ski", "Skiing"]];
const say = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const sportOf = (g: Goal): CardioType | null => (isEndurance(g.kind) ? g.kind : null);
/** The way the plan keeps a goal. */
const aimOf = (c: Chosen, from: Draft["from"]): PlanAim => {
  const sport = sportOf(c.goal);
  return { ...(c.id ? { id: c.id } : {}), name: c.name, date: c.date, heavy: c.goal.kind === "strength", sport, size: c.goal.size, from: sport ? (from[sport] ?? null) : null };
};
const isSize = (a: Size | null | undefined, b: Size | null) => !!a && !!b && a.distanceM === b.distanceM && a.climbM === b.climbM;

type Props = {
  /** The gear and the bell, which the server draws. */
  topButtons: React.ReactNode;
  places: PlaceOption[];
  city: City | null;
  /** Their biggest recent one of each kind. */
  known: Record<string, Size | null>;
  lifts: ScoredSet[];
  goals: MyGoal[];
  initialGoal: string | null;
  /** One they were just making in the goal planner. */
  initialNew: { name: string; placeId: string | null; date: string | null } | null;
  hasPlan: boolean;
  today: string;
};

export function Guide(props: Props) {
  const again = useSyncExternalStore(never, draft.found, () => null);
  useEffect(
    () => () => {
      draft.forget();
      dropPlanSeed();
    },
    []
  );
  return <Steps key={again ? "again" : "new"} {...props} again={again} />;
}

function Steps({ topButtons, places, city, known, lifts, goals, initialGoal, initialNew, hasPlan, today, again }: Props & { again: Draft | null }) {
  const router = useRouter();
  const unit = useDistanceUnit();
  const seed = useSyncExternalStore(never, planSeed, () => null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const mineAt = (id: string | null): Chosen | null => {
    const g = goals.find((x) => x.id === id);
    return g ? { id: g.id, name: g.name, placeId: null, goal: g.goal, date: g.date } : null;
  };
  const [s, setAll] = useState<Draft>(() => {
    if (again) return again;
    const place = places.find((p) => p.id === initialNew?.placeId);
    const own = initialNew && (place ? goalOfAdventure(place) : goalOfText(initialNew.name));
    const chosen: Chosen | null =
      initialNew && own ? { name: initialNew.name, placeId: place?.id ?? null, goal: own, date: initialNew.date ?? addDays(firstMonday(today), 84) } : mineAt(initialGoal);
    return {
        step: "aims",
        aims: chosen ? aimsOfGoal(chosen.goal) : [],
        liftTest: "five",
        adding: false,
        from: Object.fromEntries(Object.entries(known).filter(([, v]) => v !== null)),
        asked: [],
        cardio: "hike",
        lifted: lifts.length > 20 ? "regular" : lifts.length > 0 ? "some" : "new",
        gear: "gym",
        test: true,
        text: "",
        chosen: chosen ? [chosen] : [],
        days: 3,
        perDay: 1,
        minutes: 45,
        split: "any",
        week: null,
        grow: true,
        replace: true,
        pasted: [],
    };
  });
  useEffect(() => draft.keep(s), [s]);
  const set = (x: Partial<Draft>) => setAll((old) => ({ ...old, ...x }));
  const go = (step: Step, x: Partial<Draft> = {}) => {
    setError(null);
    set({ ...x, step });
    scrollToTop();
  };
  const at = STEPS.indexOf(s.step);
  const back = () => go(at < 1 ? "aims" : STEPS[at - 1]);
  const answers = {
    aims: s.aims,
    split: s.split,
    lifted: s.lifted,
    gear: s.gear,
    cardio: s.cardio,
    from: s.from,
    goals: s.chosen.map((c) => ({ ...c.goal, date: c.date })),
    days: s.days,
    perDay: s.perDay,
    minutes: s.minutes,
  };
  const top = (
    <div className="flex items-center gap-4">
      <BackButton label="Back" onClick={back} />
      <div role="img" aria-label={`Step ${at + 1} of ${STEPS.length}`} className="flex flex-1 gap-1.5">
        {STEPS.map((x, i) => (
          <span key={x} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-emerald-600 dark:bg-emerald-500" : "bg-zinc-200 dark:bg-zinc-800"}`} />
        ))}
      </div>
    </div>
  );
  const done = () => {
    draft.forget();
    dropPlanSeed();
    router.push("/levels/workout");
  };

  if (s.step === "paste")
    return <Paste onBack={() => go("aims")} onRead={(pasted) => go("hand", { pasted })} />;

  if (s.step === "hand")
    return (
      <>
        <BackButton label="Back" onClick={() => go(s.pasted.length ? "paste" : "aims")} />
        <h1 className="text-3xl font-semibold tracking-tight">{s.pasted.length ? "Check your plan" : "Your workouts"}</h1>
        {s.pasted.length > 0 && <Unread sessions={s.pasted} />}
        <WorkoutEditor plan={null} add={s.pasted} todayStr={today} onClose={() => go(s.pasted.length ? "paste" : "aims")} onSaved={done} />
      </>
    );

  // ---- 1. What to improve ----
  if (s.step === "aims") {
    const toggle = (key: AimKey) => set({ aims: s.aims.includes(key) ? s.aims.filter((k) => k !== key) : [...s.aims, key], week: null });
    const full = s.aims.length >= MAX_AIMS;
    const group = (g: "sport" | "broad") => (
      <div className="grid grid-cols-2 gap-2">
        {AIMS.filter((a) => a.group === g).map((a) => {
          const on = s.aims.includes(a.key);
          return (
            <button key={a.key} type="button" aria-pressed={on} disabled={!on && full} onClick={() => toggle(a.key)} className={`${choice(on)} flex min-h-12 items-center gap-2.5 px-3 leading-tight disabled:opacity-40`}>
              <span aria-hidden className="text-lg">{a.emoji}</span>
              {a.name}
            </button>
          );
        })}
      </div>
    );
    return (
      <>
        <div className="flex items-center justify-between gap-3">
          <BackButton href={hasPlan ? "/levels/workout" : "/levels/fitness"} label={hasPlan ? "My plan" : "Fitness"} />
          {topButtons}
        </div>
        <LevelTitle levelKey="workout" emoji="🗓️" name="Workout plan" />
        <button type="button" onClick={() => go("paste")} className={`${quiet} flex items-center justify-between text-left`}>
          Paste my plan
          <Chevron />
        </button>
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">What do you want to improve?</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Up to three. The closer to what you want to go and do, the better the plan fits.</p>
          </div>
          {group("sport")}
          <p className="pt-1 text-sm text-zinc-600 dark:text-zinc-400">Or something broader:</p>
          {group("broad")}
        </section>
        {seed && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {seed.name ? `“${seed.name}”` : "The workout you wrote"} goes in the plan the way you wrote it.
          </p>
        )}
        <button type="button" disabled={s.aims.length === 0} onClick={() => go("now")} className={primary}>
          Next
        </button>
        <button type="button" onClick={() => go("hand", { pasted: [] })} className="min-h-11 self-center px-4 text-sm font-medium underline underline-offset-2">
          Build it by hand instead
        </button>
      </>
    );
  }

  const sports = [...new Set(s.aims.flatMap((k) => aimFor(k).sport ?? []))];
  const wanted = slotsFor(answers);

  const putFrom = (kind: CardioType) => (v: Size | null) => set({ from: { ...s.from, [kind]: v }, week: null });

  // ---- 2. Where they are now ----
  if (s.step === "now")
    return (
      <>
        {top}
        <h1 className="text-3xl font-semibold tracking-tight">Where are you now?</h1>
        {sports.map((kind) => <Longest key={kind} kind={kind} mine={known[kind] ?? null} value={s.from[kind] ?? null} unit={unit} onPut={putFrom(kind)} />)}
        {sports.length === 0 && (
          <Question label="Cardio you’d rather do">
            {CARDIO.map(([key, name]) => <Pick key={key} on={s.cardio === key} onClick={() => set({ cardio: key, week: null })}>{name}</Pick>)}
          </Question>
        )}
        <Question label="Lifting weights">
          {LIFTED.map((x) => <Pick key={x.key} on={s.lifted === x.key} onClick={() => set({ lifted: x.key, week: null })}>{x.name}</Pick>)}
        </Question>
        <Question label="What you can use">
          {GEAR.map((x) => <Pick key={x.key} on={s.gear === x.key} onClick={() => set({ gear: x.key, week: null })}>{x.name}</Pick>)}
        </Question>
        <div>
          <Check on={s.test} set={(test) => set({ test })}>Start with a test week</Check>
          <p className="pl-[1.875rem] text-sm text-zinc-600 dark:text-zinc-400">
            One timed effort for each sport, and a lifting test you can pick. Worth it even if you know your numbers: it’s how you’ll see them go up.
          </p>
        </div>
        <button type="button" onClick={() => go("goal", { asked: sports })} className={primary}>Next</button>
      </>
    );

  // ---- 3. What it's for ----
  if (s.step === "goal")
    return (
      <>
        {top}
        <GoalPage
          places={places}
          city={city}
          goals={goals}
          aims={s.aims}
          from={s.from}
          known={known}
          asked={s.asked}
          onFrom={(kind, v) => putFrom(kind)(v)}
          test={s.test}
          text={s.text}
          chosen={s.chosen}
          unit={unit}
          today={today}
          adding={s.adding}
          onText={(text) => set({ text })}
          onChange={(chosen) => set({ chosen, week: null })}
          onAdd={(c) => {
            // What it takes is trained too, when there's room for it.
            const more = s.chosen.length || !s.aims.some((k) => aimsOfGoal(c.goal).includes(k)) ? aimsOfGoal(c.goal) : [];
            const has = sportOf(c.goal) !== null && s.aims.some((k) => aimFor(k).sport === c.goal.kind);
            set({ chosen: [...s.chosen, c], aims: has ? s.aims : [...new Set([...s.aims, ...more])].slice(0, MAX_AIMS), adding: false, text: "", week: null });
            scrollToTop();
          }}
          onAdding={(adding) => {
            set({ adding, text: "" });
            scrollToTop();
          }}
          mineAt={mineAt}
          onNext={() => go("time")}
        />
      </>
    );

  // ---- 4. How much time ----
  if (s.step === "time") {
    const lifting = wanted.filter((w) => w.slot === "lift").length;
    const whole = lifting > 0 && s.split !== "whole" && s.split !== "any" && bodiesFor(s.split, lifting)[0] === "all";
    return (
      <>
        {top}
        <h1 className="text-3xl font-semibold tracking-tight">How much time do you have?</h1>
        <Question label="Days a week">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <Pick key={n} small on={s.days === n} onClick={() => set({ days: n, week: null })}>{n}</Pick>)}
        </Question>
        <p className="-mt-3 text-sm text-zinc-600 dark:text-zinc-400">Fewer that you keep beats more that you don’t. You can add days later.</p>
        <Question label="How long each time">
          {[30, 45, 60, 90].map((n) => <Pick key={n} on={s.minutes === n} onClick={() => set({ minutes: n, week: null })}>{n} min</Pick>)}
        </Question>
        <Question label="Workouts on one of those days">
          <Pick on={s.perDay === 1} onClick={() => set({ perDay: 1, week: null })}>One</Pick>
          <Pick on={s.perDay === 1.5} onClick={() => set({ perDay: 1.5, week: null })}>Two on some days</Pick>
          <Pick on={s.perDay === 2} onClick={() => set({ perDay: 2, week: null })}>Two every day</Pick>
        </Question>
        {hasLifting(wanted) && (
          <>
            <Question label="Splitting up the lifting">
              {SPLITS.map((x) => <Pick key={x.key} on={s.split === x.key} onClick={() => set({ split: x.key, week: null })}>{x.name}</Pick>)}
            </Question>
            {whole && (
              <p className="-mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                This week has {lifting === 1 ? "one day" : `${lifting} days`} for lifting, so {lifting === 1 ? "it’s" : "they’re"} whole body: that way nothing gets skipped.
              </p>
            )}
          </>
        )}
        <button
          type="button"
          onClick={() => {
            if (s.week) return go("week");
            const week = planWeek(answers, lifts, browserUnits(), today);
            go("week", { week: seed ? putTheirs(week, seed.workout, seed.name) : week });
          }}
          className={primary}
        >
          Show my week
        </button>
      </>
    );
  }

  // ---- 5. The week ----
  const week = s.week ?? [];
  const goals_ = [...s.chosen].sort((x, y) => x.date.localeCompare(y.date));
  if (s.step === "week") {
    const long = (k: CardioType) => week.some((x) => x.slot === "long" && x.workout?.exercises.some((e) => e.type === k));
    const without = goals_.filter((c) => c.goal.size && sportOf(c.goal) && !long(sportOf(c.goal)!));
    return (
      <>
        {top}
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Your week</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">Move anything to another day, or open a workout to change what’s in it.</p>
        </div>
        <Week sessions={week} perDay={Math.ceil(s.perDay)} power={s.aims.includes("power")} onChange={(next) => set({ week: next })} />
        {without.length > 0 && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            There’s no room for a long {ONE[sportOf(without[0].goal)!]} in this week, so it doesn’t build up to {without.map((c) => c.name).join(" or ")}. Another day a week would fix that.
          </p>
        )}
        {s.aims.includes("fat") && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Losing fat is mostly about food: eating a little less than you use. Lifting is here so what you lose is fat, not muscle.{" "}
            <Link href="/levels/nutrition" className="font-medium underline underline-offset-2">Plan your food</Link>
          </p>
        )}
        <button type="button" disabled={week.length === 0} onClick={() => go("road")} className={primary}>Next</button>
      </>
    );
  }

  // ---- 6. How it'll go ----
  const mine = goals_.flatMap((c) => goals.find((g) => g.id === c.id) ?? []).filter((g) => g.weekly.length > 0);
  const plan: WorkoutPlan = {
    length: 7,
    start: mondayOf(today),
    sessions: week,
    grow: s.grow
      ? { since: firstMonday(today), test: s.test, liftTest: s.liftTest, lifted: null, ...withGoals(goals_.map((c) => aimOf(c, s.from))) }
      : null,
  };
  const lifts_ = week.some((x) => x.kind === "strength" && x.slot !== "climb" && x.workout);
  function save() {
    setError(null);
    start(async () => {
      const to = goals_.map((c): PlanGoal =>
        c.id
          ? { id: c.id, replace: s.replace ? (goals.find((g) => g.id === c.id)?.weekly ?? []).map((a) => a.id) : [] }
          : { name: c.name, adventureId: c.placeId, kind: c.goal.kind, size: c.goal.size, from: aimOf(c, s.from).from, tri: c.goal.tri ?? null, target: c.date, unit }
      );
      const r = await startWorkoutPlan(today, plan, to).catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      if ("error" in r) setError(r.error);
      else done();
    });
  }
  return (
    <>
      {top}
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">How it’ll go</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {s.grow ? "You don’t have to remember any of this. Each day on your calendar says what to do." : "The same week, every week, until you change it."}
        </p>
      </div>
      {s.grow && (
        <Road
          stages={roadOf(plan, unit)}
          test={
            lifts_ && (
              <div className="mt-3 flex flex-col gap-2">
                <div role="group" aria-label="How to test your lifting" className="flex flex-wrap gap-2">
                  {LIFT_TESTS.map((k) => <Pick key={k} on={s.liftTest === k} onClick={() => set({ liftTest: k })}>{LIFT_TEST[k].name}</Pick>)}
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{LIFT_TEST[s.liftTest].about}</p>
              </div>
            )
          }
        />
      )}
      <div className="flex flex-col gap-1">
        {s.grow && <Check on={s.test} set={(test) => set({ test })}>Start with a test week</Check>}
        <Check on={s.grow} set={(grow) => set({ grow })}>Adjust it as the weeks go by</Check>
      </div>
      {mine.length > 0 && (
        <div className="flex flex-col gap-1">
          <Check on={s.replace} set={(replace) => set({ replace })}>Replace what you do for {mine.map((g) => g.name).join(" and ")} now</Check>
          <p className="pl-[1.875rem] text-sm text-zinc-600 dark:text-zinc-400">
            {mine.flatMap((g) => g.weekly.map((a) => a.name)).join(", ")}. {s.replace ? "They go to Archived, with everything you’ve done." : "They stay on your calendar next to the plan."}
          </p>
        </div>
      )}
      {hasPlan && <p className="text-sm text-zinc-600 dark:text-zinc-400">This takes the place of the plan you have now. What you’ve already done stays.</p>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <button type="button" disabled={pending || week.length === 0} onClick={save} className={primary}>
        {pending ? "Adding…" : "Put it on my calendar"}
      </button>
    </>
  );
}

const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** The weeks as a trail: a dot where each stretch starts, and a flag on every day it's for. */
function Road({ stages, test }: { stages: Stage[]; test: React.ReactNode }) {
  return (
    <ol className="flex flex-col">
      {stages.map((x, i) => {
        const goal = x.key === "goal";
        return (
          <li key={`${x.key} ${x.from}`} className="relative flex gap-4 pb-6 last:pb-0">
            {i < stages.length - 1 && <span aria-hidden className="absolute bottom-0 left-[0.6875rem] top-7 border-l-2 border-dashed border-zinc-300 dark:border-zinc-700" />}
            <span aria-hidden className="flex h-7 w-6 shrink-0 items-center justify-center">
              {goal ? (
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-emerald-700 dark:text-emerald-400">
                  <path d="M6 3v18" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" />
                  <path d="M6 4h12l-3 4 3 4H6z" fill="currentColor" />
                </svg>
              ) : (
                <span className={`h-3 w-3 rounded-full ${x.key === "test" ? "bg-emerald-600 ring-4 ring-emerald-600/25 dark:bg-emerald-500 dark:ring-emerald-500/25" : x.key === "build" || x.key === "heavy" ? "bg-emerald-600 dark:bg-emerald-500" : "border-2 border-emerald-600 dark:border-emerald-500"}`} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className={goal ? "text-xl font-semibold tracking-tight" : "font-semibold"}>{x.title}</h2>
              <p className="text-sm text-zinc-500">
                {goal ? say(x.from) : x.to ? `${shortDay(x.from)} to ${shortDay(x.to)}, ${x.when}` : `From ${shortDay(x.from)} on`}
              </p>
              {x.lines.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5 text-sm font-medium">
                  {x.lines.map((l) => <li key={l}>{l}</li>)}
                </ul>
              )}
              {x.text && <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{x.text}</p>}
              {x.key === "test" && test}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const Chevron = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-5 w-5 shrink-0">
    <path d="M9 6l6 6-6 6" />
  </svg>
);
function Question({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
/** The longest one they've done lately: theirs from what they logged, or about how far. */
function Longest({ kind, mine, value, unit, onPut }: { kind: CardioType; mine: Size | null; value: Size | null; unit: "km" | "mi"; onPut: (v: Size | null) => void }) {
  return (
    <Question label={`The longest ${ONE[kind]} you’ve done lately`}>
      {mine && <Pick on={isSize(value, mine)} onClick={() => onPut(mine)}>{saySize(kind, mine, unit)}</Pick>}
      <Pick on={!value} onClick={() => onPut(null)}>None yet</Pick>
      {START_CHOICES[kind].filter((x) => !mine || saySize(kind, x, unit) !== saySize(kind, mine, unit)).map((x) => (
        <Pick key={x.distanceM} on={isSize(value, x)} onClick={() => onPut(x)}>{saySize(kind, x, unit)}</Pick>
      ))}
    </Question>
  );
}
function Pick({ on, small, onClick, children }: { on: boolean; small?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`${choice(on)} ${small ? "min-w-10 flex-1 !px-0 !text-center" : ""}`}>
      {children}
    </button>
  );
}

// ---- The goal ------------------------------------------------------------------------

const IDEAS: Partial<Record<AimKey, string[]>> = {
  distance: ["Run a 5K", "Run a 10K", "Run a half marathon", "Run a marathon"],
  ultra: ["Run a 50K", "Run 50 miles"],
  middle: ["Run my fastest mile"],
  sprint: ["Run my fastest 200 m"],
  cycling: ["Ride 50 miles", "Ride a century"],
  swimming: ["Swim a mile"],
  strength: ["Squat my body weight", "Bench press 225 lb", "Deadlift 315 lb"],
  muscular: ["Do 50 push-ups in a row"],
  power: ["Power clean my body weight"],
  fitness: ["Run a 5K", "Do my first pull-up"],
  fat: ["Run a 5K", "Hike 10 miles"],
  aerobic: ["Run a 10K", "Hike 10 miles"],
  anaerobic: ["Run my fastest mile"],
};

function GoalPage({
  places,
  city,
  goals,
  aims,
  from,
  known,
  asked,
  onFrom,
  test,
  text,
  chosen,
  adding,
  unit,
  today,
  onText,
  onChange,
  onAdd,
  onAdding,
  mineAt,
  onNext,
}: {
  places: PlaceOption[];
  city: City | null;
  goals: MyGoal[];
  aims: AimKey[];
  from: Partial<Record<CardioType, Size | null>>;
  known: Record<string, Size | null>;
  asked: CardioType[];
  onFrom: (kind: CardioType, v: Size | null) => void;
  /** A test week comes first. */
  test: boolean;
  text: string;
  chosen: Chosen[];
  adding: boolean;
  unit: "km" | "mi";
  today: string;
  onText: (t: string) => void;
  onChange: (c: Chosen[]) => void;
  onAdd: (c: Chosen) => void;
  onAdding: (on: boolean) => void;
  mineAt: (id: string) => Chosen | null;
  onNext: () => void;
}) {
  const found = useMemo(() => findPlaces(places, text, city, today), [places, text, city, today]);
  const nearby = useMemo(() => {
    if (!city) return [];
    // What's near and like what they picked: a hike for hiking, a wall for climbing.
    const kinds = new Set(aims.flatMap((k) => (k === "climbing" ? ["climb"] : (aimFor(k).sport ?? (aimFor(k).group === "broad" ? "hike" : [])))));
    const names = new Set([...goals, ...chosen].map((x) => x.name));
    return pickNearby(places.filter((p) => kinds.has(p.category) && !names.has(p.name)), city).slice(0, 3);
  }, [places, city, aims, goals, chosen]);
  /** When they'd be ready for each, one after the other. */
  const readyFor = (list: Chosen[]) => {
    const g: Grow = { since: firstMonday(today), test, lifted: null, ...withGoals(list.map((c) => aimOf(c, from))) };
    const long = (type: CardioType) => ({ slot: "long" as const, days: [5], workout: { unit: "lb" as const, exercises: [{ id: "x", name: "", sets: 1, target: null, measure: "reps" as const, weight: null, restSec: 0, type, distanceM: null, climbM: null, packKg: null }] } });
    return readiness(g, CARDIO.map(([k]) => long(k)));
  };
  const choose = (name: string, goal: Goal, p: PlaceOption | null) => {
    const c: Chosen = { name: name.slice(0, 120), placeId: p?.id ?? null, goal, date: addDays(today, 371) };
    const on = readyFor([...chosen, c]).find((x) => x.goal.name === c.name && x.goal.date === c.date)?.on ?? addDays(firstMonday(today), 84);
    const last = addDays(today, 371);
    onAdd({ ...c, date: p?.eventOn && p.eventOn > addDays(today, 7) ? p.eventOn : on < last ? on : last });
  };
  const pick = (p: PlaceOption) => choose(p.name, goalOfAdventure(p, (askedRace(text)?.exact ?? null) as RaceKey | null), p);
  const said = text.trim();

  if (chosen.length > 0 && !adding) {
    const ready = readyFor(chosen);
    const order = [...chosen].sort((a, b) => a.date.localeCompare(b.date));
    const close = order.flatMap((c, i) => (i && daysBetween(order[i - 1].date, c.date) < 21 ? [{ a: order[i - 1], b: c, days: daysBetween(order[i - 1].date, c.date) }] : []))[0];
    const tooSoon = chosen.some((c) => c.date <= addDays(today, 6));
    // One they weren't asked about, under the first goal that needs it.
    const newTo = new Map([...order].reverse().flatMap((c) => (c.goal.size && sportOf(c.goal) && !asked.includes(sportOf(c.goal)!) ? [[sportOf(c.goal)!, c] as const] : [])));
    return (
      <>
        <h1 className="text-3xl font-semibold tracking-tight">What it’s for</h1>
        <ul className="flex flex-col divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {order.map((c) => (
            <OneGoal
              key={`${c.id ?? ""} ${c.name} ${chosen.indexOf(c)}`}
              c={c}
              ready={ready.find((x) => x.goal.name === c.name && x.goal.date === c.date) ?? null}
              unit={unit}
              today={today}
              onDate={(date) => onChange(chosen.map((x) => (x === c ? { ...x, date } : x)))}
              onRemove={() => onChange(chosen.filter((x) => x !== c))}
            >
              {[...newTo].filter(([, x]) => x === c).map(([kind]) => (
                <Longest key={kind} kind={kind} mine={known[kind] ?? null} value={from[kind] ?? null} unit={unit} onPut={(v) => onFrom(kind, v)} />
              ))}
            </OneGoal>
          ))}
        </ul>
        {close && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            {close.a.name} and {close.b.name} are {close.days === 0 ? "on the same day" : close.days === 1 ? "a day apart" : `${close.days} days apart`}. Most people need two to four weeks after a hard one, so take it easy on whichever matters less.
          </p>
        )}
        {chosen.length < MAX_GOALS && (
          <button type="button" onClick={() => onAdding(true)} className={quiet}>+ Add another goal</button>
        )}
        <button type="button" disabled={tooSoon} onClick={onNext} className={primary}>Next</button>
      </>
    );
  }
  const ideas = [...new Set(aims.flatMap((k) => IDEAS[k] ?? []))].filter((t) => ![...goals, ...chosen].some((x) => x.name === t)).slice(0, 5);
  const open = goals.filter((g) => !chosen.some((c) => c.id === g.id));
  const hits = [...found.named, ...found.races, ...found.routes].slice(0, 5);
  return (
    <>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{chosen.length ? "And what else?" : "What’s it for?"}</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {chosen.length ? "The plan builds up to each one in turn, and keeps the others going." : "A day to get ready for gives the plan somewhere to go. You can add more than one."}
        </p>
      </div>
      {open.length > 0 && (
        <ul className="flex flex-col gap-2">
          {open.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => onAdd(mineAt(g.id)!)} className={`${quiet} flex w-full items-center justify-between gap-3 border-emerald-700 text-left dark:border-emerald-600`}>
                <span className="min-w-0">
                  {g.name}
                  <span className="block text-sm font-normal text-zinc-600 dark:text-zinc-400">Your goal, {say(g.date)}</span>
                </span>
                <Chevron />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (said) choose(inCapitals(said), goalOfText(said), null);
        }}
      >
        <input type="text" value={text} maxLength={120} onChange={(e) => onText(e.target.value)} placeholder="Climb a peak, bench 225 lb…" aria-label="Your goal" className={field} />
        {said && <button type="submit" className={primary}><span className="block truncate">Go with “{said}”</span></button>}
      </form>
      {hits.length > 0 && <Places list={hits} unit={unit} today={today} onPick={pick} />}
      {!said && (
        <>
          <div className="flex flex-wrap gap-2">
            {ideas.map((t) => <Pick key={t} on={false} onClick={() => choose(t, goalOfText(t), null)}>{t}</Pick>)}
          </div>
          {nearby.length > 0 && city && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-semibold tracking-tight">Near {shortCity(city)}</h2>
              <Places list={nearby} unit={unit} today={today} onPick={pick} />
            </section>
          )}
        </>
      )}
      {chosen.length ? (
        <button type="button" onClick={() => onAdding(false)} className={quiet}>That’s all</button>
      ) : (
        <button type="button" onClick={onNext} className={quiet}>No goal yet</button>
      )}
    </>
  );
}

function OneGoal({
  c,
  ready,
  unit,
  today,
  onDate,
  onRemove,
  children,
}: {
  c: Chosen;
  ready: { on: string; late: boolean } | null;
  unit: "km" | "mi";
  today: string;
  onDate: (d: string) => void;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  const sport = sportOf(c.goal);
  const past = c.date <= addDays(today, 6);
  const short = !past && ready?.late;
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">{c.name}</h2>
          {c.goal.size && sport && <p className="text-sm text-zinc-600 dark:text-zinc-400">{saySize(sport, c.goal.size, unit)}</p>}
        </div>
        <button type="button" aria-label={`Take out ${c.name}`} onClick={onRemove} className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-xl leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
          ×
        </button>
      </div>
      {children}
      {c.id ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{say(c.date)}. Change the day on its own page.</p>
      ) : (
        <input
          type="date"
          aria-label={`When is ${c.name}?`}
          value={c.date}
          min={addDays(today, 7)}
          max={addDays(today, 371)}
          onChange={(e) => e.target.value && onDate(e.target.value)}
          aria-invalid={past}
          className={`${field} max-w-56`}
        />
      )}
      {(past || short || !c.id) && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {past
            ? "Give it at least a week."
            : short
              ? `You’d be ready around ${say(ready!.on)}, adding a little each week. Sooner means getting part of the way.`
              : ready
                ? "Enough time to build up to it."
                : "Twelve weeks is enough to see a real change. Any day works."}
        </p>
      )}
      {short && !c.id && ready!.on <= addDays(today, 371) && (
        <button type="button" onClick={() => onDate(ready!.on)} className={`${choice(false)} self-start`}>
          Use {say(ready!.on)}
        </button>
      )}
    </li>
  );
}

// ---- The week ------------------------------------------------------------------------

function Week({ sessions, perDay, power, onChange }: { sessions: Session[]; perDay: number; power: boolean; onChange: (s: Session[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const notes = restNotes(sessions, power).slice(0, 3);
  const covers = sayCoverage(sessions);
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {DAY_NAMES.map((name, d) => {
          const today = sessions.filter((s) => s.days.includes(d));
          if (today.length === 0)
            return (
              <li key={name} className="flex items-center gap-3 py-2 text-sm text-zinc-500">
                <span className="w-16 shrink-0 pl-2.5 font-medium">{name}</span>Rest
              </li>
            );
          return today.map((s) => (
            <li key={s.id} className="flex flex-col py-1.5">
              <div className="flex items-start gap-3">
                <select
                  aria-label={`Day for ${sessionName(s)}`}
                  value={d}
                  onChange={(e) => onChange(moveTo(sessions, s.id, Number(e.target.value), perDay))}
                  className="min-h-11 w-16 shrink-0 rounded-md border border-zinc-300 bg-white px-1.5 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {DAY_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
                </select>
                <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className="flex min-h-11 min-w-0 flex-1 items-start justify-between gap-2 py-1 text-left">
                  <span className="min-w-0">
                    <span className="font-medium">{kindOf(s.kind).emoji} {sessionName(s)}</span>
                    <span className="text-sm text-zinc-500">, {s.minutes} min</span>
                    {open !== s.id && exerciseLines(s.workout).length > 0 && (
                      <span className="block text-sm text-zinc-600 dark:text-zinc-400">{exerciseLines(s.workout).join(", ")}</span>
                    )}
                  </span>
                  <span className={`pt-1 text-zinc-500 transition-transform motion-reduce:transition-none ${open === s.id ? "rotate-90" : ""}`}><Chevron /></span>
                </button>
              </div>
              {open === s.id && (
                <OpenWorkout
                  s={s}
                  onChange={(x) => onChange(sessions.map((y) => (y.id === s.id ? { ...y, ...x } : y)))}
                  onRemove={() => onChange(sessions.filter((y) => y.id !== s.id))}
                />
              )}
            </li>
          ));
        })}
      </ol>
      {notes.map((n) => (
        <p key={n.text} className="flex gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <span aria-hidden>💤</span>
          {n.text}
        </p>
      ))}
      {covers && <p className="text-sm text-zinc-600 dark:text-zinc-400">{covers}</p>}
    </div>
  );
}

/** Keeps what's being typed; the week gets it as numbers. */
function OpenWorkout({ s, onChange, onRemove }: { s: Session; onChange: (x: Partial<Session>) => void; onRemove: () => void }) {
  const [typed, setTyped] = useState<WorkoutDraft>(() => (s.workout ? draftOf(s.workout) : { ...browserUnits(), exercises: [] }));
  return (
    <div className="py-2">
      <SessionCard
        s={s}
        length={0}
        workout={typed}
        onWorkout={(d) => {
          setTyped(d);
          const list = d.exercises.filter((x) => x.type || x.name.trim());
          onChange({ workout: list.length ? toWorkoutPlan({ ...d, exercises: list }) : null });
        }}
        onChange={onChange}
        onRemove={onRemove}
      />
    </div>
  );
}

// ---- Pasting one ------------------------------------------------------------------------

function Paste({ onBack, onRead }: { onBack: () => void; onRead: (s: Session[]) => void }) {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [none, setNone] = useState(false);
  return (
    <>
      <BackButton label="Back" onClick={onBack} />
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Paste your plan</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">From your notes, a coach or an AI. Start each workout with its day, then one exercise on each line.</p>
      </div>
      <textarea
        value={text}
        rows={10}
        maxLength={12000}
        aria-label="Your plan"
        placeholder={"Mon: Upper body, 45 min\nBench press 3x5 @ 135 lb\nPull-up 3x8\nTue: Easy run, 30 min\nRun 3 mi"}
        onChange={(e) => {
          setText(e.target.value);
          setNone(false);
        }}
        className={`${field} py-3`}
      />
      {none && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          No workouts found in that. Each one has to start with its day, such as “Mon: Legs”.
        </p>
      )}
      <button
        type="button"
        disabled={!text.trim()}
        onClick={() => {
          const { sessions } = readWorkouts(text, browserUnits());
          if (sessions.length) onRead(sessions);
          else setNone(true);
        }}
        className={primary}
      >
        Next
      </button>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(WORKOUT_PROMPT).then(() => setCopied(true), () => setCopied(false))}
        className={quiet}
      >
        {copied ? "Copied. Paste it into your AI" : "Copy instructions for an AI"}
      </button>
    </>
  );
}

function Unread({ sessions }: { sessions: Session[] }) {
  const n = sessions.reduce((a, s) => a + (s.notes ? s.notes.split("\n").length : 0), 0);
  if (n === 0) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      {n === 1 ? "One line wasn’t" : `${n} lines weren’t`} an exercise with sets or a distance, so {n === 1 ? "it’s" : "they’re"} in the notes of the workout {n === 1 ? "it was" : "they were"} under.
    </p>
  );
}
