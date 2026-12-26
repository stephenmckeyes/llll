"use client";

// ---------------------------------------------------------------------------
// EntryHistory — charts + log for Form / Workout activities (migration 0092),
// shown in the activity's History modal.
//
// - Numeric form answers (Number / Scale) → one trend chart per question.
// - Workouts → one trend chart per exercise: top weight per session (or total
//   reps / seconds when no weight is logged).
// - Pick-one / Pick-several / Yes-No answers → a small counts table.
// - Every logged entry is also listed below (the table view), so no value is
//   reachable only by hovering.
//
// Chart spec (dataviz method): single series → no legend (the title names
// it); 2px line, round joins; ≥8px end dot with a 2px surface ring; hairline
// recessive grid; only the latest value is direct-labeled; crosshair snaps
// to the nearest point on pointer move AND arrow keys (same readout on focus).
// Series color = categorical slot 1, validated against this app's surfaces
// (#2a78d6 on white, #3987e5 on zinc-950). Text stays in ink tokens.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";

import { getActivityEntryHistory, type LoggedEntry } from "@/app/actions/entries";
import { EntryDetails } from "@/app/_components/entry-modals";
import { planDistUnit, scaleBounds, summarizeWorkout, trimNum } from "@/lib/domain/entries";

type Point = { date: string; value: number };
type Series = {
  key: string;
  title: string;
  unit: string;
  domain?: [number, number];
  points: Point[];
};
type CountTable = { key: string; title: string; total: number; rows: Array<[string, number]> };

const dayOf = (e: LoggedEntry) => e.scheduledFor ?? e.occurredAt.slice(0, 10);

function buildSeries(history: LoggedEntry[]): { series: Series[]; counts: CountTable[] } {
  const asc = [...history].sort(
    (a, b) => dayOf(a).localeCompare(dayOf(b)) || a.occurredAt.localeCompare(b.occurredAt)
  );
  const series = new Map<string, Series>();
  const counts = new Map<string, { title: string; total: number; m: Map<string, number> }>();

  for (const e of asc) {
    const date = dayOf(e);
    if (e.entry.kind === "form") {
      for (const f of e.entry.schema.fields) {
        const v = e.entry.answers[f.id];
        if ((f.type === "number" || f.type === "scale" || f.type === "duration") && typeof v === "number") {
          const s = series.get(f.id) ?? { key: f.id, title: f.label, unit: "", points: [] };
          s.title = f.label; // latest label wins
          s.unit = f.type === "number" ? f.unit ?? "" : f.type === "duration" ? "min" : "";
          if (f.type === "scale") {
            const b = scaleBounds(f);
            s.domain = [b.min, b.max];
          }
          s.points.push({ date, value: v });
          series.set(f.id, s);
        } else if (
          (f.type === "single_select" || f.type === "multi_select" || f.type === "yes_no") &&
          v !== null &&
          v !== undefined
        ) {
          const c = counts.get(f.id) ?? { title: f.label, total: 0, m: new Map<string, number>() };
          c.title = f.label;
          c.total++;
          const picked = Array.isArray(v) ? v : [typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)];
          for (const p of picked) c.m.set(p, (c.m.get(p) ?? 0) + 1);
          counts.set(f.id, c);
        }
      }
    } else {
      for (const row of summarizeWorkout(e.entry)) {
        if (row.setsDone === 0) continue;
        if (row.exercise.type) {
          if (row.distance === null) continue;
          // The unit is part of the key: km and miles never share a line.
          const unit = planDistUnit(e.entry.plan);
          const key = `${row.exercise.id}:d:${unit}`;
          const s = series.get(key) ?? { key, title: "", unit, points: [] };
          s.title = `${row.exercise.name} · distance`;
          s.points.push({ date, value: row.distance });
          series.set(key, s);
          continue;
        }
        const useWeight = row.topWeight !== null;
        const key = `${row.exercise.id}:${useWeight ? "w" : "v"}`;
        const s = series.get(key) ?? { key, title: "", unit: "", points: [] };
        s.title = `${row.exercise.name} · ${
          useWeight ? "top weight" : row.exercise.measure === "seconds" ? "total seconds" : "total reps"
        }`;
        s.unit = useWeight ? e.entry.plan.unit : row.exercise.measure === "seconds" ? "s" : "reps";
        s.points.push({ date, value: useWeight ? (row.topWeight as number) : row.totalValue });
        series.set(key, s);
      }
    }
  }
  return {
    series: [...series.values()],
    counts: [...counts.entries()].map(([key, c]) => ({
      key,
      title: c.title,
      total: c.total,
      rows: [...c.m.entries()].sort((a, b) => b[1] - a[1]),
    })),
  };
}

export function EntryHistory({ activityId }: { activityId: string }) {
  const [history, setHistory] = useState<LoggedEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getActivityEntryHistory(activityId)
      .then((r) => {
        if (!cancelled) setHistory(r);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activityId]);

  return history ? <EntryHistoryView history={history} /> : null;
}

/** The charts + log for already-loaded entries (newest first). Also used
 *  read-only for a friend's shared activity. */
export function EntryHistoryView({ history }: { history: LoggedEntry[] }) {
  const [showAll, setShowAll] = useState(false);
  const built = useMemo(() => buildSeries(history), [history]);

  if (history.length === 0) return null;

  const listed = showAll ? history : history.slice(0, 10);

  return (
    <section className="mt-5 flex flex-col gap-4">
      <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">Progress</h3>
      {built.series.map((s) =>
        s.points.length >= 2 ? (
          <TrendChart key={s.key} series={s} />
        ) : (
          <div key={s.key} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">{s.title}</span>
            <span className="font-semibold tabular-nums">
              {trimNum(s.points[0].value)}
              {s.unit ? ` ${s.unit}` : ""}
            </span>
          </div>
        )
      )}
      {built.counts.map((c) => (
        <div key={c.key} className="flex flex-col gap-1">
          <p className="text-sm font-medium">{c.title}</p>
          <table className="w-full text-sm">
            <tbody>
              {c.rows.map(([label, n]) => (
                <tr key={label} className="border-b border-zinc-100 last:border-0 dark:border-zinc-900">
                  <td className="py-1 pr-2">{label}</td>
                  <td className="py-1 text-right tabular-nums text-zinc-600 dark:text-zinc-400">
                    {n} of {c.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
          Logged ({history.length})
        </p>
        {listed.map((e) => (
          <div key={e.completionId} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <p className="mb-1.5 text-xs text-zinc-500">
              {new Date(`${dayOf(e)}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" })}
            </p>
            <EntryDetails logged={e} />
          </div>
        ))}
        {history.length > 10 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="self-start rounded px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            {showAll ? "Show fewer" : `Show all ${history.length}`}
          </button>
        )}
      </div>
    </section>
  );
}

// ---- TrendChart ---------------------------------------------------------------

const VB_W = 320;
const VB_H = 120;
const PAD = { top: 14, right: 40, bottom: 18, left: 30 };

function niceStep(span: number): number {
  const raw = span / 3;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * pow;
}

function TrendChart({ series }: { series: Series }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const pts = series.points;

  const geo = useMemo(() => {
    const t = pts.map((p) => Date.parse(`${p.date}T00:00:00Z`));
    const t0 = Math.min(...t);
    const t1 = Math.max(...t);
    const byIndex = t1 === t0; // all on one day → space evenly
    let lo: number;
    let hi: number;
    if (series.domain) {
      [lo, hi] = series.domain;
    } else {
      const vMin = Math.min(...pts.map((p) => p.value));
      const vMax = Math.max(...pts.map((p) => p.value));
      const span = vMax - vMin || Math.max(1, Math.abs(vMax) * 0.2);
      const step = niceStep(span);
      lo = Math.floor((vMin === vMax ? vMin - span / 2 : vMin) / step) * step;
      hi = Math.ceil((vMin === vMax ? vMax + span / 2 : vMax) / step) * step;
      if (lo === hi) hi = lo + step;
    }
    const step = niceStep(hi - lo);
    const ticks: number[] = [];
    for (let v = lo; v <= hi + step / 1e6 && ticks.length < 6; v += step) ticks.push(+v.toFixed(6));
    const iw = VB_W - PAD.left - PAD.right;
    const ih = VB_H - PAD.top - PAD.bottom;
    const x = (i: number) =>
      PAD.left + (byIndex ? (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw) : ((t[i] - t0) / (t1 - t0)) * iw);
    const y = (v: number) => PAD.top + ih - ((v - lo) / (hi - lo || 1)) * ih;
    const xs = pts.map((_, i) => x(i));
    const ys = pts.map((p) => y(p.value));
    return { xs, ys, ticks, y, iw };
  }, [pts, series.domain]);

  const last = pts.length - 1;
  const fmt = (v: number) => `${trimNum(v)}${series.unit ? ` ${series.unit}` : ""}`;
  const fmtDate = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  function nearestFromClientX(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * VB_W;
    let best = 0;
    for (let i = 1; i < geo.xs.length; i++) {
      if (Math.abs(geo.xs[i] - vx) < Math.abs(geo.xs[best] - vx)) best = i;
    }
    setActive(best);
  }

  const path = geo.xs.map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${geo.ys[i].toFixed(1)}`).join(" ");
  const a = active ?? null;
  const tipLeftPct = a === null ? 0 : (geo.xs[a] / VB_W) * 100;
  const tipShift = tipLeftPct < 22 ? "0%" : tipLeftPct > 78 ? "-100%" : "-50%";

  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{series.title}</span>
        <span className="shrink-0 text-xs text-zinc-500">{pts.length} entries</span>
      </figcaption>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="block h-auto w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          role="img"
          tabIndex={0}
          aria-label={`${series.title}: ${pts.length} entries, latest ${fmt(pts[last].value)} on ${fmtDate(pts[last].date)}. Use the arrow keys to read each entry.`}
          onPointerMove={(e) => nearestFromClientX(e.clientX)}
          onPointerDown={(e) => nearestFromClientX(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((v) => v ?? last)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              setActive((v) => Math.max(0, (v ?? last) - 1));
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              setActive((v) => Math.min(last, (v ?? last) + 1));
            }
          }}
        >
          {/* Hairline grid + recessive tick labels */}
          {geo.ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={PAD.left + geo.iw}
                y1={geo.y(t)}
                y2={geo.y(t)}
                className="stroke-zinc-200 dark:stroke-zinc-800"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <text x={PAD.left - 5} y={geo.y(t)} dy="0.32em" textAnchor="end" className="fill-zinc-500" fontSize={9}>
                {trimNum(t)}
              </text>
            </g>
          ))}
          <text x={geo.xs[0]} y={VB_H - 4} textAnchor="start" className="fill-zinc-500" fontSize={9}>
            {fmtDate(pts[0].date)}
          </text>
          <text x={geo.xs[last]} y={VB_H - 4} textAnchor="end" className="fill-zinc-500" fontSize={9}>
            {fmtDate(pts[last].date)}
          </text>

          {/* Crosshair */}
          {a !== null && (
            <line
              x1={geo.xs[a]}
              x2={geo.xs[a]}
              y1={PAD.top - 6}
              y2={VB_H - PAD.bottom}
              className="stroke-zinc-400 dark:stroke-zinc-600"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* The series */}
          <path
            d={path}
            fill="none"
            className="stroke-[#2a78d6] dark:stroke-[#3987e5]"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {/* End dot (r=4 → 8px) with a 2px surface ring, + latest value label */}
          <circle
            cx={geo.xs[last]}
            cy={geo.ys[last]}
            r={4}
            className="fill-[#2a78d6] stroke-white dark:fill-[#3987e5] dark:stroke-zinc-950"
            strokeWidth={2}
          />
          <text
            x={geo.xs[last] + 7}
            y={geo.ys[last]}
            dy="0.32em"
            className="fill-zinc-900 dark:fill-zinc-100"
            fontSize={10}
            fontWeight={600}
          >
            {trimNum(pts[last].value)}
          </text>
          {a !== null && a !== last && (
            <circle
              cx={geo.xs[a]}
              cy={geo.ys[a]}
              r={4}
              className="fill-[#2a78d6] stroke-white dark:fill-[#3987e5] dark:stroke-zinc-950"
              strokeWidth={2}
            />
          )}
        </svg>
        {a !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-md border border-zinc-200 bg-white px-2 py-1 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
            style={{ left: `${tipLeftPct}%`, transform: `translate(${tipShift}, -100%)` }}
            role="status"
          >
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3 rounded bg-[#2a78d6] dark:bg-[#3987e5]" aria-hidden />
              <span className="text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {fmt(pts[a].value)}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500">{fmtDate(pts[a].date)}</div>
          </div>
        )}
      </div>
    </figure>
  );
}
