"use client";

// The workout plan: a week or a rotation someone put in, one level for how much of the
// health benefit of exercise it covers, and one activity that shows each day's part.

import { useState } from "react";

import { putWorkoutPlanOnCalendar, takeWorkoutPlanOff, type MyWorkoutPlan } from "@/app/actions/workout-plan";
import { DAY_NAMES } from "@/lib/domain/plan-text";
import {
  MIN_MARKED,
  exerciseLines,
  kindOf,
  planDay,
  scoreWorkouts,
  sessionName,
  sessionsOn,
  workoutLevel,
  type Kind,
  type WorkoutPlan,
} from "@/lib/domain/workout-plan";
import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";

import { CoachLink } from "./coach-link";
import { card, list, primary, quiet, secondary, useSave } from "./health-shared";
import { Bar } from "./level-row";
import { WorkoutEditor } from "./workout-editor";

const ICON: Record<string, Kind> = { cardio: "easy", strength: "strength", hard: "hard", balance: "balance" };

export function WorkoutView({ data, todayStr }: { data: MyWorkoutPlan; todayStr: string }) {
  const [editing, setEditing] = useState(false);
  const { plan, done } = data;
  const title = (
    <h1 className="text-3xl font-semibold tracking-tight">
      <span aria-hidden>🗓️</span> Workout plan
    </h1>
  );
  if (editing || !plan)
    return (
      <div className="flex flex-col gap-6">
        {title}
        {editing ? (
          <WorkoutEditor plan={plan} todayStr={todayStr} onClose={() => setEditing(false)} />
        ) : (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Say what you do on which days, with sets, reps and weights if you like. Your calendar then shows each day’s
              workout, ready to start. Or have a coach write it for you.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setEditing(true)} className={primary}>
                Make my plan
              </button>
              <CoachLink levelKey="strength" />
            </div>
          </>
        )}
      </div>
    );
  const planned = scoreWorkouts(plan);
  const counted = done.marked >= MIN_MARKED;
  return (
    <div className="flex flex-col gap-6">
      {title}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setEditing(true)} className={primary}>
          Edit my plan
        </button>
        <CoachLink levelKey="strength" />
      </div>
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
        const sessions = sessionsOn(plan, day);
        return (
          <li key={day} className={`flex gap-3 px-4 py-2.5 ${day === today ? "bg-zinc-100 dark:bg-zinc-900" : ""}`}>
            <span className="w-14 shrink-0 font-medium">
              {plan.length === 7 ? DAY_NAMES[day] : `Day ${day + 1}`}
              {day === today && <span className="block text-xs font-normal text-zinc-500">Today</span>}
            </span>
            {sessions.length === 0 ? (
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
