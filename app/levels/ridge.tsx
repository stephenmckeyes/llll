// Where a level sits on the climb from 1 to 99, drawn as an elevation profile
// like the ones on trail maps. The colored part is the ground already covered.

// Height (0–100) at evenly spaced points: a climb with false summits, so the
// line never says a level is "worth" an exact height.
const PROFILE = [4, 7, 6, 12, 17, 15, 20, 28, 33, 30, 36, 45, 43, 48, 57, 62, 58, 64, 74, 79, 76, 84, 93, 100];
const W = 300, H = 72, TOP = 6;
const y = (h: number) => H - (h / 100) * (H - TOP);
const x = (i: number) => (i / (PROFILE.length - 1)) * W;
const LINE = PROFILE.map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(h).toFixed(1)}`).join("");
const pct = (px: number, py: number) => `${((px / W) * 100).toFixed(1)}% ${((py / H) * 100).toFixed(1)}%`;

export function Ridge({ level, bar }: { level: number; bar: string }) {
  const at = ((Math.min(99, Math.max(1, level)) - 1) / 98) * (PROFILE.length - 1);
  const i = Math.min(PROFILE.length - 2, Math.floor(at));
  const h = PROFILE[i] + (PROFILE[i + 1] - PROFILE[i]) * (at - i);
  // Whole numbers: the browser shortens long decimals, which React reports.
  const px = Math.round(x(at)), py = Math.round(y(h));
  const covered = [
    ...PROFILE.slice(0, i + 1).map((p, k) => pct(x(k), y(p))),
    pct(px, py),
    pct(px, H),
    pct(0, H),
  ];
  return (
    <div aria-hidden className="relative">
      <div className={`absolute inset-0 ${bar}`} style={{ clipPath: `polygon(${covered.join(", ")})` }} />
      <svg viewBox={`0 0 ${W} ${H}`} className="relative block w-full overflow-visible text-zinc-400 dark:text-zinc-600">
        <path d={LINE} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx={px} cy={py} r="5" className="fill-white stroke-zinc-900 dark:fill-zinc-950 dark:stroke-zinc-50" strokeWidth="2.5" />
      </svg>
    </div>
  );
}
