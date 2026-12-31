// The way up to a mission, drawn as the elevation profile on a trail map: one point per
// long day, as high as that day is big, ending at the goal. What's behind you is filled in.

import type { MissionDay } from "@/app/actions/missions";

const W = 300, H = 92, TOP = 14;
const y = (share: number) => Math.round((H - share * (H - TOP)) * 10) / 10;
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function Climb({
  days,
  target,
  first,
  peak,
  goal,
}: {
  days: MissionDay[];
  target: string;
  /** The first long day, the biggest one and the goal, in words. */
  first: string;
  peak: string;
  goal: string;
}) {
  if (days.length < 2) return null;
  // The goal gets a little room to itself at the end.
  const x = (i: number) => Math.round((i / days.length) * (W - 8) * 10) / 10;
  const points = [...days.map((d, i) => [x(i), y(d.share)] as const), [W - 8, y(1)] as const];
  const line = points.map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join("");
  const behind = days.findLastIndex((d) => d.done);
  const ground = (n: number) => `${points.slice(0, n).map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join("")}L${points[n - 1][0]} ${H}L0 ${H}Z`;
  return (
    <figure className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Long days from ${first} to ${peak}, then ${goal}`} className="block w-full overflow-visible">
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
            <title>{`${short(d.date)}: ${Math.round(d.share * 100)}% of the goal${d.done ? ", done" : ""}`}</title>
          </circle>
        ))}
        {/* The flag at the top. */}
        <path d={`M${W - 8} ${y(1)}V2l8 3.5-8 3.5`} strokeWidth="1.5" strokeLinejoin="round" className="fill-emerald-600 stroke-zinc-900 dark:fill-emerald-500 dark:stroke-zinc-100" />
      </svg>
      <figcaption className="flex justify-between gap-4 text-xs text-zinc-600 dark:text-zinc-400">
        <span>
          {short(days[0].date)}
          <br />
          {first}
        </span>
        <span className="text-right">
          {short(target)}
          <br />
          {goal}
        </span>
      </figcaption>
    </figure>
  );
}
