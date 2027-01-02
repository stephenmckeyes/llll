"use client";

// One mission: what to do today, the climb, one next step, this week, the way there, who's with you.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { addToMission, closeMission, finishMission, moveMission, setFinishLine, shareMission, type MissionView } from "@/app/actions/missions";
import { ShareLinkButton } from "@/app/_components/share-link";
import { ShareWith, type Friend } from "@/app/_components/share-with";
import { addDays, countdown, isEndurance, sayDistance, saySize } from "@/lib/domain/mission";
import { celebrate } from "@/lib/ui/celebrate";
import type { DayOfWeek } from "@/lib/validators/rhythm";

import { Climb } from "./climb";
import { DayPicker } from "./day-picker";
import { Today } from "./today";

const primary =
  "inline-flex min-h-12 items-center justify-center rounded-lg bg-zinc-900 px-5 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const secondary =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-300 bg-white px-4 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900";
const fullDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

type Open = "date" | "finish" | "share" | "add" | "stop" | null;

export function MissionDetail({ mission: m, today, friends }: { mission: MissionView; today: string; friends: Friend[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [date, setDate] = useState(m.targetDate ?? "");
  const [finish, setFinish] = useState(m.finish ?? "");
  const [name, setName] = useState("");
  const [days, setDays] = useState<DayOfWeek[]>(["mon", "wed", "fri"]);
  // After six there isn't much of today left.
  const [from] = useState(() => (new Date().getHours() < 18 ? today : addDays(today, 1)));

  // Marked on this page, until the server has caught up.
  const items = m.now?.items ?? [];
  const seen = items.map((i) => `${i.id}:${i.status}:${i.completionCount}`).join();
  const fromServer = () => new Map(items.flatMap((i) => (i.status === "pending" ? [] : [[i.id, i.status] as const])));
  const [marks, setMarks] = useState(fromServer);
  const [wasSeen, setWasSeen] = useState(seen);
  if (wasSeen !== seen) {
    setWasSeen(seen);
    setMarks(fromServer());
  }
  const extra = (activityId: string) =>
    items.filter((i) => i.activity.id === activityId).reduce((n, i) => n + Number(marks.get(i.id) === "completed") - Number(i.status === "completed"), 0);

  function run(job: () => Promise<{ ok: true } | { error: string }>, then?: () => void) {
    setError(null);
    start(async () => {
      const r = await job().catch(() => ({ error: "Couldn't save that. Check your connection and try again." }));
      if ("error" in r) return setError(r.error);
      setOpen(null);
      then?.();
      router.refresh();
    });
  }
  const toggle = (o: Open) => setOpen((x) => (x === o ? null : o));

  const { plan, long } = m;
  const kind = plan && isEndurance(plan.kind) ? plan.kind : null;
  const size = plan?.size ?? null;
  const far = (share: number) => (kind && size ? sayDistance(kind, size.distanceM * share, plan!.unit) : "");
  const when = countdown(m.targetDate, today);
  const activities = m.activities.map((a) => ({ ...a, done: Math.min(a.total, Math.max(0, a.done + extra(a.id))) }));
  const done = activities.reduce((n, a) => n + a.done, 0);
  const total = activities.reduce((n, a) => n + a.total, 0);
  const tooEarly = date !== "" && date <= from;
  // The guide builds a full week toward it. Not for learning Spanish, and not twice.
  const canTrain =
    !m.doneOn && m.plan !== null && m.plan.kind !== "learn" && m.plan.kind !== "other" && m.targetDate !== null && m.targetDate > today && !m.activities.some((a) => a.name === "Workout plan");
  const asking = m.doneOn !== null || m.next.kind === "did-it";
  const reach = Math.max(0, ...long.map((d) => d.share));
  const nextRoad = m.road.find((s) => !s.done);

  // One thing at a time.
  const nextUp = (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
      {m.doneOn ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">You did it</h2>
          <Link href="/mission/new" className={primary}>
            Pick what&rsquo;s next
          </Link>
          <button type="button" disabled={pending} onClick={() => run(() => closeMission(m.id, false), () => router.push("/"))} className={secondary}>
            Put this one away
          </button>
        </>
      ) : m.next.kind === "did-it" ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">Did you do it?</h2>
          <button type="button" disabled={pending} onClick={() => run(() => finishMission(m.id, m.targetDate), () => celebrate("You did it!"))} className={primary}>
            Yes
          </button>
          <button type="button" onClick={() => toggle("date")} className={secondary}>
            Not yet, pick another date
          </button>
        </>
      ) : m.next.kind === "plan-week" ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">Next: something to do each week</h2>
          <button type="button" onClick={() => toggle("add")} className={primary}>
            Add one
          </button>
        </>
      ) : m.next.kind === "back" ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">Next: ease back in</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Your workout plan kept building while you were away. It can step back to where you were.</p>
          <Link href="/levels/workout" className={primary}>
            See my plan
          </Link>
        </>
      ) : m.next.kind === "friend" ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">Next: choose an accountability buddy</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">They see your progress and motivate you to finish.</p>
          <button type="button" aria-expanded={open === "share"} onClick={() => toggle("share")} className={primary}>
            Choose someone
          </button>
        </>
      ) : m.next.kind === "invite" ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">Next: invite people for the day</h2>
          <Link href={`/adventures?open=${m.adventureId}`} className={primary}>
            Invite people
          </Link>
        </>
      ) : m.next.kind === "road" && nextRoad ? (
        <>
          <h2 className="text-xl font-semibold tracking-tight">Next: try {nextRoad.name}</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Smaller than {m.name}, and good practice for it.</p>
          <Link href={`/adventures?open=${nextRoad.id}`} className={primary}>
            Take a look
          </Link>
        </>
      ) : null}
      {open === "share" && (
        <>
          {friends.length > 0 && <ShareWith friends={friends} shared={m.people.map((p) => p.id)} onShare={(id) => shareMission(m.id, id)} />}
          <ShareLinkButton kind="mission" refId={m.id} className={secondary}>
            {friends.length > 0 ? "Ask someone who isn’t on Mission" : "Ask a friend"}
          </ShareLinkButton>
        </>
      )}
    </section>
  );

  return (
    <>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{m.name}</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {m.finish && <span className="block font-medium text-zinc-900 dark:text-zinc-50">Finish line: {m.finish}</span>}
          {m.doneOn ? `Done on ${fullDate(m.doneOn)}` : m.targetDate ? `${fullDate(m.targetDate)}${when ? `, ${when}` : ""}` : "No date yet"}
        </p>
      </div>

      {asking && nextUp}
      {!m.doneOn && m.now && (
        <Today
          now={m.now}
          today={today}
          marks={marks}
          onMark={(id, status) =>
            setMarks((was) => {
              const now = new Map(was);
              if (status) now.set(id, status);
              else now.delete(id);
              return now;
            })
          }
        />
      )}

      {kind && size && m.targetDate && long.length > 1 && (
        <Climb days={long} target={m.targetDate} kind={kind} size={size} unit={plan!.unit} />
      )}
      {!m.doneOn && long.length > 1 && reach < 0.78 && (
        <p className="-mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          The biggest day before it is about {Math.round(reach * 20) * 5}% of it. A later date leaves time for more.
        </p>
      )}

      {!asking && m.next.kind !== "keep-going" && nextUp}

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">This week</h2>
          {total > 0 && (
            <span className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">
              {done} of {total} done
            </span>
          )}
        </div>
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {activities.map((a) => (
            <li key={a.id}>
              <Link href={`/activities/${a.id}/edit`} className="flex min-h-12 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.name}</span>
                  <span className="block text-sm text-zinc-600 dark:text-zinc-400">{a.often}</span>
                </span>
                <span className="flex shrink-0 gap-1" aria-label={`${a.done} of ${a.total} this week`}>
                  {Array.from({ length: a.total }, (_, i) => (
                    <span key={i} className={`h-3 w-3 rounded-full ${i < a.done ? "bg-emerald-600 dark:bg-emerald-500" : "bg-zinc-200 dark:bg-zinc-700"}`} />
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {!m.doneOn && (
          <button type="button" aria-expanded={open === "add"} onClick={() => toggle("add")} className={`${secondary} self-start`}>
            + Add something
          </button>
        )}
        {open === "add" && (
          <form
            className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addToMission(m.id, { name, days }, from), () => setName(""));
            }}
          >
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
              autoFocus
              placeholder="What will you do?"
              aria-label="Name"
              className="min-h-11 w-full rounded-md border border-zinc-300 bg-white px-3 text-base focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50"
            />
            <DayPicker days={days} onChange={setDays} />
            <button type="submit" disabled={pending} className={`${secondary} self-start`}>
              {pending ? "Adding…" : "Add"}
            </button>
          </form>
        )}
      </section>

      {m.road.length > 0 && !m.doneOn && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold tracking-tight">Good ones on the way</h2>
          <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
            {m.road.map((s) => (
              <li key={s.id}>
                <Link href={`/adventures?open=${s.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate font-medium">{s.name}</span>
                  {s.done && <span className="shrink-0 text-sm text-emerald-700 dark:text-emerald-400">✓ Done</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {m.people.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold tracking-tight">With you</h2>
          <p className="text-zinc-600 dark:text-zinc-400">{m.people.map((p) => p.name).join(", ")}</p>
        </section>
      )}

      <section className="flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="flex flex-wrap gap-2">
          {!m.doneOn && (
            <button type="button" aria-expanded={open === "date"} onClick={() => toggle("date")} className={secondary}>
              {m.targetDate ? "Change the date" : "Set a date"}
            </button>
          )}
          {!m.doneOn && m.ownFinish && (
            <button type="button" aria-expanded={open === "finish"} onClick={() => toggle("finish")} className={secondary}>
              {m.finish ? "Change the finish line" : "Set a finish line"}
            </button>
          )}
          {!m.doneOn && m.next.kind !== "did-it" && (
            <button type="button" disabled={pending} onClick={() => run(() => finishMission(m.id, today), () => celebrate("You did it!"))} className={secondary}>
              I did it
            </button>
          )}
          {canTrain && (
            <Link href={`/levels/workout/new?goal=${m.id}`} className={secondary}>
              Make a workout plan for it
            </Link>
          )}
          {m.adventureId && (
            <Link href={`/adventures?open=${m.adventureId}`} className={secondary}>
              About it
            </Link>
          )}
          {!m.doneOn && (
            <button type="button" aria-expanded={open === "stop"} onClick={() => toggle("stop")} className={secondary}>
              Stop this goal
            </button>
          )}
          {m.doneOn && (
            <button type="button" disabled={pending} onClick={() => run(() => finishMission(m.id, null))} className={secondary}>
              Not done after all
            </button>
          )}
        </div>
        {open === "date" && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (date) run(() => moveMission(m.id, date, from));
            }}
          >
            <input
              type="date"
              value={date}
              min={addDays(from, 1)}
              onChange={(e) => setDate(e.target.value)}
              aria-label="The date"
              aria-invalid={tooEarly}
              className={`min-h-11 rounded-md border bg-white px-3 text-base dark:bg-zinc-900 ${
                tooEarly ? "border-red-600 text-red-700 dark:border-red-500 dark:text-red-400" : "border-zinc-300 dark:border-zinc-700"
              }`}
            />
            <button type="submit" disabled={pending || !date || tooEarly || date === m.targetDate} className={secondary}>
              {pending ? "Moving…" : "Move it"}
            </button>
            {tooEarly && (
              <p role="alert" className="basis-full text-sm font-medium text-red-700 dark:text-red-400">
                {date < today ? "That day has already passed." : "That’s too soon."} Pick one from {fullDate(addDays(from, 1))} on.
              </p>
            )}
          </form>
        )}
        {open === "finish" && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => setFinishLine(m.id, finish));
            }}
          >
            <input
              type="text"
              value={finish}
              onChange={(e) => setFinish(e.target.value)}
              maxLength={80}
              autoFocus
              placeholder="How will you know you did it?"
              aria-label="Your finish line"
              className="min-h-11 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 text-base focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50"
            />
            <button type="submit" disabled={pending || finish.trim() === (m.finish ?? "")} className={secondary}>
              {pending ? "Saving…" : "Save"}
            </button>
          </form>
        )}
        {open === "stop" && (
          <div className="flex flex-col gap-2 text-sm">
            <p>Keep what you do for it each week on your calendar? What you&rsquo;ve done stays either way.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={pending} onClick={() => run(() => closeMission(m.id, false), () => router.push("/"))} className={secondary}>
                Keep it
              </button>
              <button type="button" disabled={pending} onClick={() => run(() => closeMission(m.id, true), () => router.push("/"))} className={secondary}>
                Take it off
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
