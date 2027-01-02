"use client";

// ---------------------------------------------------------------------------
// ReviewSlides — tap / swipe / arrow-key through one review. Data only: each
// slide answers one question, and a slide with nothing to show is left out.
//
// Bars: one hue (validated chart blue) over a neutral "planned" track, values
// written on or beside every bar, so nothing depends on color or hovering.
// ---------------------------------------------------------------------------

import { TAGS_ON, type TagMap } from "@/lib/domain/tags";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { markReviewSeen } from "@/app/actions/reviews";
import type { WeeklyAdventure } from "@/app/actions/weekly-adventure";
import { SwipeNav } from "@/app/_components/swipe-nav";
import { formatClimb, toDist, type CardioType } from "@/lib/domain/cardio";
import { trimNum } from "@/lib/domain/entries";
import type { Gain } from "@/lib/domain/level-gains";
import { sayDistance } from "@/lib/domain/mission";
import type { Quote } from "@/lib/domain/quotes";
import {
  CADENCE_LABEL,
  periodLabel,
  previousPeriod,
  rateOf,
  type ActivityLine,
  type Bar,
  type Cadence,
  type Review,
  type Training,
} from "@/lib/domain/reviews";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

import { WeeklyAdventureSlide } from "./weekly-adventure";

const NOUN: Record<Cadence, string> = {
  week: "week",
  month: "month",
  quarter: "quarter",
  half: "half-year",
  year: "year",
};
const FILL = "bg-[#2a78d6] dark:bg-[#3987e5]";

/** `bare` = nothing above it on the page. */
type Slide = { key: string; title: string; body: ReactNode; bare?: true };

function slidesOf(r: Review, gains: Gain[], fresh: number): Slide[] {
  const last = `last ${NOUN[r.period.cadence]}`;
  const out: Slide[] = [{ key: "total", title: "Overall", body: <Overall r={r} last={last} /> }];

  const worked = (bars: Bar[]) => bars.some((b) => b.planned > 0);
  if (worked(r.trend.bars)) {
    out.push({
      key: "trend",
      title: r.trend.by === "day" ? "Day by day" : r.trend.by === "week" ? "Week by week" : "Month by month",
      body: <Columns bars={r.trend.bars} />,
    });
  }
  if (worked(r.weekdays)) {
    out.push({ key: "weekdays", title: "Days of the week", body: <Weekdays bars={r.weekdays} /> });
  }
  if (r.strongest.length > 0) {
    out.push({ key: "strong", title: "Most consistent", body: <Lines lines={r.strongest} last={last} /> });
  }
  if (r.slipping.length > 0) {
    out.push({ key: "slip", title: "Needs attention", body: <Lines lines={r.slipping} last={last} /> });
  }
  if (r.training) out.push({ key: "training", title: "Workouts", body: <Workouts t={r.training} last={last} open={r.open} /> });
  if (gains.length > 0) out.push({ key: "gains", title: gains.length === 1 ? "A level went up" : "Levels that went up", body: <Gains list={gains} /> });
  if (r.numbers.length > 0) {
    out.push({
      key: "numbers",
      title: "Logged results",
      body: (
        <Rows>
          {r.numbers.map((n) => (
            <Row
              key={n.key}
              label={n.title}
              value={`${trimNum(n.value)} ${n.unit}`.trim()}
              sub={`${n.kind === "best" ? "Best" : n.kind === "total" ? "Total" : "Average"} · ${n.activity}`}
              delta={
                // A running total isn't comparable with a finished period's.
                n.prev === null || (r.open && n.kind === "total")
                  ? null
                  : `${trimNum(n.prev)} ${last}`
              }
            />
          ))}
        </Rows>
      ),
    });
  }
  if (r.glad.length > 0) {
    out.push({
      key: "glad",
      title: "Worth it",
      body: (
        <Rows>
          {r.glad.map((g) => (
            <Row key={g.id} label={g.name} value={`${g.glad} of ${g.of}`} share={g.glad / g.of} />
          ))}
        </Rows>
      ),
    });
  }
  if (TAGS_ON && r.tags.length > 0) {
    const max = Math.max(...r.tags.map((t) => t.done));
    out.push({
      key: "tags",
      title: "Where your effort went",
      body: (
        <Rows>
          {r.tags.map((t) => (
            <Row
              key={t.name}
              label={t.name}
              value={`${t.done} done`}
              share={t.done / max}
              delta={r.total.prev && !r.open ? `${t.prev} ${last}` : null}
            />
          ))}
        </Rows>
      ),
    });
  }
  if (r.adventures.length > 0) {
    out.push({
      key: "adventures",
      title: "Adventures",
      body: (
        <>
          <Big n={r.adventures.length}>{fresh === 0 ? "" : fresh >= r.adventures.length ? (fresh === 1 ? "somewhere new" : "all somewhere new") : `${fresh} of them somewhere new`}</Big>
          <Rows>
            {r.adventures.map((a, i) => (
              <Row key={`a${i}`} label={a.name} value={shortDate(a.date)} />
            ))}
          </Rows>
        </>
      ),
    });
  }
  return out;
}

export function ReviewSlides({
  review,
  gains,
  fresh,
  quote,
  adventure = null,
  week,
  tagMap,
  today,
}: {
  review: Review;
  gains: Gain[];
  /** How many of its adventures were somewhere they'd never been. */
  fresh: number;
  /** Ends a finished one. */
  quote: Quote | null;
  /** The week's adventure, on the latest review of each length. */
  adventure?: WeeklyAdventure | null;
  /** The week it was picked for. */
  week: string;
  tagMap: TagMap;
  today: string;
}) {
  const slides = slidesOf(review, gains, fresh);
  if (adventure) {
    slides.push({
      key: "try",
      title: adventure.kind === "pick" && adventure.fit === "reach" ? "One to work toward" : "One to try",
      body: (
        <>
          {adventure.kind === "pick" && <Nudge r={review} reach={adventure.fit === "reach"} />}
          <WeeklyAdventureSlide week={week} pick={adventure} tagMap={tagMap} today={today} />
        </>
      ),
    });
  }
  if (quote) slides.push({ key: "quote", title: `${quote.by} said`, bare: true, body: <LastWord q={quote} /> });
  const [i, setI] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { cadence, start } = review.period;
  const at = Math.min(i, slides.length - 1);
  const go = (to: number) => {
    setI(Math.max(0, Math.min(slides.length - 1, to)));
    bodyRef.current?.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (!review.open) void markReviewSeen(cadence, start).catch(() => {});
  }, [review.open, cadence, start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The arrows belong to the add form while it's open.
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowRight") setI((v) => Math.min(slides.length - 1, v + 1));
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides.length]);

  const btn =
    "min-h-12 flex-1 touch-manipulation rounded-md px-4 text-center text-sm font-medium";
  const quiet = `${btn} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900`;
  const strong = `${btn} flex items-center justify-center bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300`;

  return (
    <main className="trail-top mx-auto flex h-full w-full max-w-2xl flex-col gap-4 bg-white px-6 pb-4 pt-6 dark:bg-zinc-950">
      <header className="flex shrink-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-zinc-500">
            {CADENCE_LABEL[cadence]} review{review.open ? " · so far" : ""}
          </p>
          <p className="truncate text-base font-semibold">{periodLabel(review.period)}</p>
        </div>
        <Link
          href="/reviews"
          aria-label="Close review"
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-2xl leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
        >
          ×
        </Link>
      </header>
      <div className="flex shrink-0 gap-1" aria-hidden>
        {slides.map((s, n) => (
          <span
            key={s.key}
            className={`h-1 flex-1 rounded-full ${n <= at ? "bg-zinc-900 dark:bg-zinc-100" : "bg-zinc-200 dark:bg-zinc-800"}`}
          />
        ))}
      </div>

      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto">
        <SwipeNav onPrev={() => go(at - 1)} onNext={() => go(at + 1)} className="flex min-h-full flex-col gap-5 py-2">
          <h1 aria-live="polite" className={slides[at].bare ? "sr-only" : "text-2xl font-semibold tracking-tight"}>
            {slides[at].title}
            <span className="sr-only">, slide {at + 1} of {slides.length}</span>
          </h1>
          {slides[at].body}
        </SwipeNav>
      </div>

      <div className="flex shrink-0 gap-2">
        {at > 0 && (
          <button type="button" onClick={() => go(at - 1)} className={quiet}>
            Back
          </button>
        )}
        {at < slides.length - 1 ? (
          <button type="button" onClick={() => go(at + 1)} className={strong}>
            Next
          </button>
        ) : (
          <Link href="/reviews" className={strong}>
            Done
          </Link>
        )}
      </div>
    </main>
  );
}

// ---- Slides -------------------------------------------------------------------

function Overall({ r, last }: { r: Review; last: string }) {
  const { total: t } = r;
  const rate = rateOf(t);
  const prev = t.prev ? rateOf(t.prev) : null;
  if (rate === null) {
    return (
      <p className="text-sm text-zinc-500">
        Nothing was due {r.open ? "yet" : `in this ${NOUN[r.period.cadence]}`}.
      </p>
    );
  }
  return (
    <>
      <div>
        <p className="text-6xl font-semibold tabular-nums tracking-tight">{rate}%</p>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {t.done} of {t.planned} done
          {prev !== null && ` · ${prev === rate ? `same as ${last}` : `${Math.abs(rate - prev)} points ${rate > prev ? "up" : "down"} from ${last}`}`}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Days with something done" value={`${t.activeDays} of ${t.days}`} />
        <Stat label="Days with everything done" value={String(t.fullDays)} />
        <Stat label="Missed" value={String(t.missed)} />
        <Stat label="Not marked" value={String(t.unmarked)} />
      </dl>
      {t.prev && (
        <p className="text-xs text-zinc-500">
          Compared with {periodLabel(previousPeriod(r.period))}: {t.prev.done} of {t.prev.planned} done.
        </p>
      )}
    </>
  );
}

function Big({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div>
      <p className="text-6xl font-semibold tabular-nums tracking-tight">{n}</p>
      {children && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{children}</p>}
    </div>
  );
}

const SPORT: Record<CardioType, string> = { run: "Running", hike: "Walking and hiking", bike: "Cycling", swim: "Swimming", ski: "Skiing" };

function Workouts({ t, last, open }: { t: Training; last: string; open: boolean }) {
  const unit = useDistanceUnit();
  const more = t.prev === null || open ? null : t.count - t.prev;
  const far = (type: CardioType, m: number) => (type === "swim" ? sayDistance(type, m, unit) : `${trimNum(Math.round(toDist(m, unit) * 10) / 10)} ${unit}`);
  const top = Math.max(...t.bars.map((b) => b.count));
  const every = t.bars.length > 8 ? Math.ceil(t.bars.length / 5) : 1;
  return (
    <>
      <Big n={t.count}>
        on {t.days} day{t.days === 1 ? "" : "s"}
        {more === null ? "" : more === 0 ? `, the same as ${last}` : `, ${Math.abs(more)} ${more > 0 ? "more" : "fewer"} than ${last}`}
      </Big>
      <ol className="flex h-32 items-end gap-1">
        {t.bars.map((b, i) => (
          <li key={i} aria-label={`${b.label}: ${b.count}`} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
            <span aria-hidden className="text-center text-xs tabular-nums text-zinc-600 dark:text-zinc-400">{b.count || ""}</span>
            <span aria-hidden style={{ height: b.count ? `${(b.count / top) * 60}%` : "2px" }} className={`block rounded-t ${b.count ? FILL : "bg-zinc-200 dark:bg-zinc-800"}`} />
            <span aria-hidden className="h-4 overflow-visible whitespace-nowrap text-center text-[11px] text-zinc-500">{i % every === 0 ? b.label : ""}</span>
          </li>
        ))}
      </ol>
      {t.far.length > 0 && (
        <Rows>
          {t.far.map((x) => (
            <Row
              key={x.type}
              label={SPORT[x.type]}
              value={far(x.type, x.distanceM)}
              sub={x.climbM >= 30 ? `${formatClimb(x.climbM, unit)} up` : undefined}
              share={x.prevM > 0 ? x.distanceM / Math.max(x.distanceM, x.prevM) : undefined}
              delta={x.prevM > 0 ? `${far(x.type, x.prevM)} ${last}` : null}
            />
          ))}
        </Rows>
      )}
    </>
  );
}

/** Where each level was on its way to 99, and the part that's new. */
function Gains({ list }: { list: Gain[] }) {
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
      {list.map((g) => (
        <li key={g.key} className="flex flex-col gap-1.5 py-3">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words font-medium">{g.name}</span>
            <span className="shrink-0 text-2xl font-semibold tabular-nums">{g.to}</span>
          </span>
          <span aria-hidden className="flex h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <span className={`h-full opacity-40 ${FILL}`} style={{ width: `${((g.from ?? 0) / 99) * 100}%` }} />
            <span className={`h-full min-w-1 rounded-r-full ${FILL}`} style={{ width: `${((g.to - (g.from ?? 0)) / 99) * 100}%` }} />
          </span>
          <span className="text-xs text-zinc-500">{g.from === null ? "Your first level" : `Up ${g.to - g.from} from ${g.from}`}</span>
        </li>
      ))}
    </ul>
  );
}

/** Out of the gym and off the usual loop, when that's all there was. */
function Nudge({ r, reach }: { r: Review; reach: boolean }) {
  const n = r.training?.count ?? 0;
  if (n === 0 || r.adventures.length > 0) return null;
  const noun = NOUN[r.period.cadence];
  return (
    <p>
      {n} workout{n === 1 ? "" : "s"} last {noun}, and none of them an adventure.{" "}
      {reach ? "Here’s what the work could be for." : "Take the next one somewhere you haven’t been."}
    </p>
  );
}

function LastWord({ q }: { q: Quote }) {
  return (
    <figure className="my-auto flex flex-col gap-5 py-8">
      <blockquote className={`text-balance font-semibold leading-snug tracking-tight font-display ${q.text.length > 150 ? "text-2xl" : "text-3xl"}`}>
        “{q.text}”
      </blockquote>
      <figcaption>
        <span className="block font-medium">{q.by}</span>
        <span className="block text-sm text-zinc-500">{q.from}</span>
      </figcaption>
    </figure>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end rounded-md bg-zinc-100 p-3 dark:bg-zinc-900">
      <dt className="text-xs text-zinc-600 dark:text-zinc-400">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** One column per day / week / month: planned as the track, done as the fill. */
function Columns({ bars }: { bars: Bar[] }) {
  const max = Math.max(...bars.map((b) => b.planned), 1);
  const every = bars.length > 8 ? Math.ceil(bars.length / 5) : 1;
  return (
    <>
      <ol className="flex h-56 items-end gap-1">
        {bars.map((b, i) => (
          <li
            key={i}
            aria-label={`${b.label}: ${b.done} of ${b.planned} done`}
            className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1"
          >
            {bars.length <= 8 && (
              <span aria-hidden className="text-center text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                {b.planned > 0 ? `${b.done}/${b.planned}` : "–"}
              </span>
            )}
            <span
              aria-hidden
              style={{ height: `${(b.planned / max) * 78}%` }}
              className="flex flex-col justify-end overflow-hidden rounded-t bg-zinc-200 dark:bg-zinc-800"
            >
              <span
                style={{ height: `${b.planned ? (b.done / b.planned) * 100 : 0}%` }}
                className={`block ${FILL}`}
              />
            </span>
            <span aria-hidden className="h-4 overflow-visible whitespace-nowrap text-center text-[11px] text-zinc-500">
              {i % every === 0 ? b.label : ""}
            </span>
          </li>
        ))}
      </ol>
      <p className="flex gap-4 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${FILL}`} /> Done
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-zinc-200 dark:bg-zinc-800" /> Planned
        </span>
      </p>
      <Extremes bars={bars} />
    </>
  );
}

function Weekdays({ bars }: { bars: Bar[] }) {
  return (
    <>
      <Rows>
        {bars
          .filter((b) => b.planned > 0)
          .map((b) => (
            <Row
              key={b.label}
              label={b.label}
              value={`${b.done} of ${b.planned} · ${rateOf(b)}%`}
              share={b.done / b.planned}
            />
          ))}
      </Rows>
      <Extremes bars={bars} />
    </>
  );
}

function Extremes({ bars }: { bars: Bar[] }) {
  const ranked = bars
    .filter((b) => b.planned > 0)
    .sort((a, b) => rateOf(b)! - rateOf(a)! || b.done - a.done);
  if (ranked.length < 2 || rateOf(ranked[0]) === rateOf(ranked[ranked.length - 1])) return null;
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  return (
    <p className="text-sm">
      Best: <strong className="font-semibold">{best.label}</strong> ({rateOf(best)}%). Lowest:{" "}
      <strong className="font-semibold">{worst.label}</strong> ({rateOf(worst)}%).
    </p>
  );
}

function Lines({ lines, last }: { lines: ActivityLine[]; last: string }) {
  return (
    <Rows>
      {lines.map((l) => (
        <Row
          key={l.id}
          label={l.name}
          value={`${rateOf(l)}%`}
          sub={`${l.done} of ${l.planned}`}
          share={l.done / l.planned}
          delta={l.prevRate === null ? null : `${l.prevRate}% ${last}`}
        />
      ))}
    </Rows>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">{children}</ul>;
}

function Row({
  label,
  value,
  sub,
  share,
  delta,
}: {
  label: string;
  value: string;
  sub?: string;
  /** 0–1 → a bar under the row. */
  share?: number;
  delta?: string | null;
}) {
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words font-medium">{label}</span>
        <span className="shrink-0 font-semibold tabular-nums">{value}</span>
      </span>
      {share !== undefined && (
        <span aria-hidden className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <span className={`block h-full rounded-full ${FILL}`} style={{ width: `${Math.round(share * 100)}%` }} />
        </span>
      )}
      {(sub || delta) && (
        <span className="flex justify-between gap-3 text-xs text-zinc-500">
          <span className="min-w-0 break-words">{sub}</span>
          <span className="shrink-0">{delta}</span>
        </span>
      )}
    </li>
  );
}

function shortDate(d: string): string {
  return new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
