"use client";

// The workout plan: a week or a rotation someone put in, one level for how much of the
// health benefit of exercise it covers, and one activity that shows each day's part.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { PendingLink } from "@/app/_components/pending-link";
import { putWorkoutPlanOnCalendar, saveWorkoutPlan, takeWorkoutPlanOff, type MyWorkoutPlan } from "@/app/actions/workout-plan";
import { addDays } from "@/lib/domain/mission";
import { DAY_NAMES } from "@/lib/domain/plan-text";
import {
  MIN_MARKED,
  exerciseLines,
  kindOf,
  mondayOf,
  planDay,
  scoreWorkouts,
  sessionName,
  sessionsOn,
  sessionsOnDate,
  workoutLevel,
  type Kind,
  type Session,
  type WorkoutPlan,
} from "@/lib/domain/workout-plan";
import type { ScoredSet } from "@/lib/domain/strength";
import { addedOn, easeBack, goalsOf, readyAgain, sayWeek } from "@/lib/domain/workout-growth";
import { withWeights } from "@/lib/domain/workout-guide";
import { newEntryId } from "@/lib/domain/entries";
import { dropPlanSeed, planSeed } from "@/lib/ui/plan-seed";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import { LevelTitle } from "./coach-link";
import { card, list, primary, quiet, secondary, useSave } from "./health-shared";
import { Bar } from "./level-row";
import { WorkoutEditor } from "./workout-editor";

const ICON: Record<string, Kind> = { cardio: "easy", strength: "strength", hard: "hard", balance: "balance" };

const never = () => () => {};

export function WorkoutView({ plan, data, lifts, todayStr }: { plan: WorkoutPlan; data: MyWorkoutPlan; lifts: ScoredSet[]; todayStr: string }) {
  // A workout written in Add Activity opens the plan with that one added, waiting for its days.
  const seed = useSyncExternalStore(never, planSeed, () => null);
  const [editing, setEditing] = useState<boolean | null>(null);
  const [adding] = useState(() => newEntryId("x").replace(/[^a-z0-9]/g, ""));
  useEffect(() => () => dropPlanSeed(), []);
  const add = useMemo(
    (): Session[] =>
      seed
        ? [
            {
              id: adding,
              kind: seed.workout.exercises.some((e) => !e.type) ? "strength" : seed.workout.exercises.some((e) => e.sets > 1) ? "hard" : "easy",
              name: seed.name,
              minutes: 45,
              body: "all",
              slot: null,
              time: null,
              notes: "",
              workout: seed.workout,
              days: [],
            },
          ]
        : [],
    [seed, adding]
  );
  const { done } = data;
  const title = <LevelTitle levelKey="workout" emoji="🗓️" name="Workout plan" />;
  if (editing ?? seed !== null)
    return (
      <div className="flex flex-col gap-6">
        {title}
        <WorkoutEditor
          key={seed ? "add" : "edit"}
          plan={plan}
          add={add}
          todayStr={todayStr}
          onClose={() => {
            dropPlanSeed();
            setEditing(false);
          }}
        />
      </div>
    );
  const weekly = plan.grow && sayWeek(plan.grow, todayStr);
  const planned = scoreWorkouts(plan);
  const counted = done.marked >= MIN_MARKED;
  return (
    <div className="flex flex-col gap-6">
      {title}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setEditing(true)} className={primary}>
          Edit my plan
        </button>
        <PendingLink href="/levels/workout/new" className={`${secondary} inline-flex items-center`}>
          Make a new one
        </PendingLink>
      </div>
      <Away plan={plan} lastDone={data.onCalendar ? data.lastDone : todayStr} todayStr={todayStr} />
      <Weights plan={plan} lifts={lifts} todayStr={todayStr} />
      {weekly && <p className="-mb-3 font-medium">{weekly}</p>}
      <Days plan={plan} todayStr={todayStr} />
      <OnCalendar on={data.onCalendar} todayStr={todayStr} />
      <section className="flex flex-col gap-2">
        <p className="text-5xl font-semibold tabular-nums">
          <span className="sr-only">Level </span>
          {workoutLevel(data)}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {counted
            ? `You did ${done.done} of your last ${done.marked} workouts. Done every time, it’s level ${planned.level}. `
            : "Your plan’s level, if you do it. "}
          It only rates long-term health. A plan built for a race or a big lift can be right for you and score lower here.
        </p>
      </section>

      <ul className={`${list} text-sm`}>
        {planned.parts.map((p) => (
          <li key={p.key} className="flex gap-3 px-4 py-3">
            <span aria-hidden className="w-6 shrink-0 text-center text-lg">{kindOf(ICON[p.key]).emoji}</span>
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{p.name}</span>
                <span className="text-right tabular-nums">{p.yours}</span>
              </span>
              <Bar share={p.score} color="bg-emerald-600 dark:bg-emerald-500" />
              <span className="text-zinc-600 dark:text-zinc-400">
                {p.add ? `${p === planned.fixes[0] ? "Would raise it most: " : "Add "}${p.add}` : "Covered"}
              </span>
            </span>
          </li>
        ))}
      </ul>

      <p className="text-xs text-zinc-500">
        From studies that followed people’s exercise and how long they lived. If you have a health condition, are pregnant or
        are coming back after a long time off, check with a doctor first.
      </p>
    </div>
  );
}

const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Two weeks with nothing done, and it kept building. One tap takes it back to where they were. */
function Away({ plan, lastDone, todayStr }: { plan: WorkoutPlan; lastDone: string | null; todayStr: string }) {
  const { save, pending, alert } = useSave();
  const eased = plan.grow && easeBack(plan.grow, plan.sessions, lastDone, todayStr);
  if (!eased) return null;
  const ready = readyAgain(eased, plan.sessions);
  return (
    <section className={card}>
      <p className="text-sm">
        <span className="font-medium">Been away?</span>
        <span className="block text-zinc-600 dark:text-zinc-400">
          {lastDone
            ? `Nothing here is marked done since ${shortDate(lastDone)}, and the plan kept building. It can step back and build up again from there.`
            : "Nothing here is marked done yet, and the plan kept building. It can start over from its first week."}
          {ready && ` You’d be ready for ${ready.name} around ${shortDate(ready.on)}, so think about moving its date.`}
        </span>
      </p>
      <button type="button" disabled={pending} onClick={() => save(() => saveWorkoutPlan(todayStr, { ...plan, grow: eased }))} className={`${secondary} self-start`}>
        {pending ? "…" : lastDone ? "Ease back in" : "Start over"}
      </button>
      {alert}
    </section>
  );
}

/** They can lift more than the plan says, or it has no weights yet: one tap puts that right. */
function Weights({ plan, lifts, todayStr }: { plan: WorkoutPlan; lifts: ScoredSet[]; todayStr: string }) {
  const { save, pending, alert } = useSave();
  const { sessions, changes } = useMemo(
    // Only when the plan is theirs to adjust: a light day by choice stays light.
    () => (plan.grow ? withWeights(plan.sessions, lifts, addedOn(plan.grow, todayStr)) : { sessions: [], changes: [] }),
    [plan, lifts, todayStr]
  );
  if (changes.length === 0) return null;
  const unit = plan.sessions.find((s) => s.workout)!.workout!.unit;
  return (
    <section className={card}>
      <p className="text-sm">
        <span className="font-medium">From what you’ve lifted</span>
        <span className="block text-zinc-600 dark:text-zinc-400">
          {changes.map((c) => `${c.name} ${c.from === null ? "" : `${c.from} to `}${c.to} ${unit}`).join(", ")}
        </span>
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => save(() => saveWorkoutPlan(todayStr, { ...plan, sessions, grow: plan.grow && { ...plan.grow, lifted: todayStr } }))}
        className={`${secondary} self-start`}
      >
        {pending ? "…" : changes.length === 1 ? "Use this weight" : "Use these weights"}
      </button>
      {alert}
    </section>
  );
}

function OnCalendar({ on, todayStr }: { on: boolean; todayStr: string }) {
  const { save, pending, alert } = useSave();
  return (
    <section className={card}>
      <p className="text-sm">
        <span className="font-medium">{on ? "On your calendar" : "One activity for all of it"}</span>
        <span className="block text-zinc-600 dark:text-zinc-400">
          {on
            ? "Each day shows that day’s workout. Change the plan here and the days ahead follow."
            : "It goes on your calendar once, and each day shows that day’s workout."}
        </span>
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => save(() => (on ? takeWorkoutPlanOff() : putWorkoutPlanOnCalendar(todayStr)))}
        className={on ? `${quiet} -ml-2 self-start` : `${secondary} self-start`}
      >
        {pending ? "…" : on ? "Take it off my calendar" : "Add to my calendar"}
      </button>
      {alert}
    </section>
  );
}

function Days({ plan, todayStr }: { plan: WorkoutPlan; todayStr: string }) {
  const format = useTimeFormat();
  const today = planDay(plan, todayStr);
  return (
    <ul className={`${list} text-sm`}>
      {Array.from({ length: plan.length }, (_, day) => {
        // A week shows this week's own numbers, the way the calendar has them.
        const date = plan.length === 7 ? addDays(mondayOf(todayStr), day) : null;
        const sessions = date ? sessionsOnDate(plan, date) : sessionsOn(plan, day);
        const goal = date && plan.grow ? goalsOf(plan.grow).find((g) => g.date === date) : undefined;
        return (
          <li key={day} className={`flex gap-3 px-4 py-2.5 ${day === today ? "bg-zinc-100 dark:bg-zinc-900" : ""}`}>
            <span className="w-14 shrink-0 font-medium">
              {plan.length === 7 ? DAY_NAMES[day] : `Day ${day + 1}`}
              {day === today && <span className="block text-xs font-normal text-zinc-500">Today</span>}
            </span>
            {goal ? (
              <span className="font-medium">{goal.name}</span>
            ) : sessions.length === 0 ? (
              <span className="text-zinc-500">Rest</span>
            ) : (
              <span className="flex min-w-0 flex-1 flex-col gap-2">
                {sessions.map((s) => (
                  <span key={s.id}>
                    <span aria-hidden>{kindOf(s.kind).emoji}</span> {sessionName(s)}
                    <span className="text-zinc-500">
                      , {s.minutes} min{s.time && ` at ${formatTime(s.time, format)}`}
                    </span>
                    {exerciseLines(s.workout).map((line, i) => (
                      <span key={i} className="block text-zinc-600 dark:text-zinc-400">{line}</span>
                    ))}
                    {s.notes && <span className="block whitespace-pre-line text-zinc-600 dark:text-zinc-400">{s.notes}</span>}
                  </span>
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
