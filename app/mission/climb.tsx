// The way up to a mission, drawn as the elevation profile on a trail map: one point per
// long day, as high as that day is far, ending at the goal. What's behind you is filled in.
// The title and the distances at the side say what it is at a glance (user, Jan 1).

import type { MissionDay } from "@/app/actions/missions";
import type { CardioType, DistUnit } from "@/lib/domain/cardio";
import { distanceMarks, metersPer, sayDistance, type Size } from "@/lib/domain/mission";

const W = 300, H = 110, TOP = 14;
const y = (share: number) => Math.round((H - share * (H - TOP)) * 10) / 10;
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const LONG: Record<CardioType, string> = { hike: "long hike", run: "long run", bike: "long ride", swim: "long swim", ski: "long ski" };

export function Climb({
  days,
  target,
  kind,
  size,
  unit,
  note,
}: {
  days: MissionDay[];
  target: string;
  kind: CardioType;
  /** The goal. */
  size: Size;
  unit: DistUnit;
  /** What it's building up to, in a line or two. */
  note?: string;
}) {
  if (days.length < 2) return null;
  // The goal gets a little room to itself at the end.
  const x = (i: number) => Math.round((i / days.length) * (W - 8) * 10) / 10;
  const points = [...days.map((d, i) => [x(i), y(d.share)] as const), [W - 8, y(1)] as const];
  const line = points.map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join("");
  const behind = days.findLastIndex((d) => d.done);
  const ground = (n: number) => `${points.slice(0, n).map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join("")}L${points[n - 1][0]} ${H}L0 ${H}Z`;
  const far = (share: number) => sayDistance(kind, size.distanceM * share, unit);
  const goal = size.distanceM / metersPer(kind, unit);
  const marks = distanceMarks(goal).map((m) => ({ label: m.toLocaleString("en-US"), at: y(m / goal) }));
  return (
    <figure className="flex flex-col gap-3">
      <figcaption>
        <p className="font-medium">Your {LONG[kind]}, week by week</p>
        {note && <p className="text-sm text-zinc-600 dark:text-zinc-400">{note}</p>}
      </figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-2 text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
        <div aria-hidden className="relative text-right">
          {/* As wide as the widest label; the rest sit at their own heights. */}
          <span className="invisible whitespace-nowrap font-semibold">{far(1)}</span>
          {[{ label: far(1), at: y(1) }, ...marks].map((m, i) => (
            <span
              key={m.label}
              style={{ top: `${(m.at / H) * 100}%` }}
              className={`absolute right-0 -translate-y-1/2 whitespace-nowrap ${i ? "" : "font-semibold text-zinc-900 dark:text-zinc-100"}`}
            >
              {m.label}
            </span>
          ))}
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Your ${LONG[kind]} goes from ${far(days[0].share)} to ${far(Math.max(...days.map((d) => d.share)))}, then ${far(1)} on the day`}
          className="block w-full overflow-visible"
        >
          {marks.map((m) => (
            <path key={m.label} d={`M0 ${m.at}H${W - 8}`} vectorEffect="non-scaling-stroke" className="stroke-zinc-200 dark:stroke-zinc-800" />
          ))}
          <path d={ground(points.length)} className="fill-emerald-600/15 dark:fill-emerald-400/15" />
          {behind > 0 && <path d={ground(behind + 1)} className="fill-emerald-600 dark:fill-emerald-500" />}
          <path d={line} fill="none" strokeWidth="1.75" strokeLinejoin="round" className="stroke-zinc-900 dark:stroke-zinc-100" />
          {days.map((d, i) => (
            <circle
              key={d.date}
              cx={points[i][0]}
              cy={points[i][1]}
              r={d.done ? 3.5 : 2.25}
              strokeWidth="1.5"
              className={
                d.done
                  ? "fill-emerald-600 stroke-white dark:fill-emerald-500 dark:stroke-zinc-950"
                  : "fill-white stroke-zinc-900 dark:fill-zinc-950 dark:stroke-zinc-100"
              }
            >
              <title>{`${short(d.date)}: ${far(d.share)}${d.done ? ", done" : ""}`}</title>
            </circle>
          ))}
          {/* The flag at the top. */}
          <path d={`M${W - 8} ${y(1)}V2l8 3.5-8 3.5`} strokeWidth="1.5" strokeLinejoin="round" className="fill-emerald-600 stroke-zinc-900 dark:fill-emerald-500 dark:stroke-zinc-100" />
        </svg>
        <div className="col-start-2 flex justify-between gap-4 pt-1">
          <span>{short(days[0].date)}</span>
          <span>{short(target)}</span>
        </div>
      </div>
    </figure>
  );
}
