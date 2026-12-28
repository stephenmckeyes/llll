// Shared by the level tables (levels.ts, sports.ts).

export type Pt = [number, number];

export const clampLevel = (l: number) => Math.min(99, Math.max(1, l));

/** Which two points x falls between; the end segments also cover what's past them. */
function segment(pts: Pt[], x: number): [Pt, Pt] {
  let i = 1;
  while (i < pts.length - 1 && x > pts[i][0]) i++;
  return [pts[i - 1], pts[i]];
}

/** Interpolate y over ln(x); the end segments continue past the table unless clamped. */
export function logInterp(pts: Pt[], x: number, clamp: boolean): number {
  if (clamp && x <= pts[0][0]) return pts[0][1];
  if (clamp && x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  const [[ax, ay], [bx, by]] = segment(pts, x);
  return ay + ((by - ay) * Math.log(x / ax)) / Math.log(bx / ax);
}

/** Straight-line interpolation. */
export function linInterp(pts: Pt[], x: number): number {
  const [[ax, ay], [bx, by]] = segment(pts, x);
  return ay + ((by - ay) * (x - ax)) / (bx - ax);
}

/** The x that gives a level, for a table read with logInterp. */
export const logInverse = (pts: Pt[], level: number): number =>
  Math.exp(linInterp(pts.map(([x, l]) => [l, Math.log(x)]), level));

export const swap = (pts: Pt[]): Pt[] => pts.map(([a, b]) => [b, a]);
