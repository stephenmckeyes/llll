// The pieces that fly when something is completed, and how they move. Drawn on one see-through
// canvas that's only there while something is in the air, and never catches a tap.

export type Bit = {
  x: number;
  y: number;
  /** Pixels a second. */
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: "paper" | "peak" | "spark" | "rocket";
  turn: number;
  spin: number;
  gravity: number;
  drag: number;
  /** Seconds: until it shows, since it did, and until it's gone. */
  wait: number;
  age: number;
  life: number;
};
type Point = { x: number; y: number };
type Size = { w: number; h: number };
type Random = () => number;

/** Pine, lake, sunrise, sun and alpenglow: the trail map's colors, brighter. */
const COLORS = ["#10b981", "#0ea5e9", "#f97316", "#facc15", "#f43f5e"];
/** Sleep mode has no blue light, so neither does this. */
const WARM = ["#d97706", "#b45309", "#e0a458", "#c2410c"];
export const colorsFor = (sleep: boolean) => (sleep ? WARM : COLORS);

/** More than this at once only makes a phone slow. */
export const MOST = 600;
/** How long a rocket climbs. */
export const CLIMB = 0.4;
/** When each rocket leaves, for the day's last one. The sound follows the same times. */
export const DAY_SHOTS = [0, 0.3, 0.55, 0.9, 1.15, 1.5, 1.75];

const between = (r: Random, a: number, b: number) => a + r() * (b - a);
const pick = <T,>(r: Random, list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];

/** Paper and little mountains, thrown upward. `lean` = which way, -1 left to 1 right. */
function paper(at: Point, count: number, speed: number, lean: number, colors: readonly string[], r: Random, wait = 0): Bit[] {
  return Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + lean * 0.5 + between(r, -0.9, 0.9) * (lean ? 0.45 : 1);
    const v = speed * between(r, 0.4, 1);
    return {
      ...at,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      size: between(r, 6, 11),
      color: pick(r, colors),
      shape: r() < 0.3 ? "peak" : "paper",
      turn: between(r, 0, Math.PI * 2),
      spin: between(r, -12, 12),
      gravity: 900,
      drag: 1.6,
      wait,
      age: 0,
      life: between(r, 1.1, 1.8) + (speed > 800 ? 0.8 : 0),
    } satisfies Bit;
  });
}

/** One rocket, and the ring of sparks it opens into. */
function firework(from: Point, to: Point, count: number, colors: readonly string[], r: Random, wait = 0): Bit[] {
  const base = { turn: 0, spin: 0, age: 0 };
  const main = pick(r, colors);
  const other = pick(r, colors);
  return [
    { ...base, ...from, vx: (to.x - from.x) / CLIMB, vy: (to.y - from.y) / CLIMB, size: 3, color: main, shape: "rocket", gravity: 0, drag: 0, wait, life: CLIMB },
    ...Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + between(r, -0.08, 0.08);
      const inner = i % 3 === 0;
      const v = (inner ? 190 : 340) * between(r, 0.85, 1.1);
      return {
        ...base,
        ...to,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        size: inner ? 2.2 : 2.8,
        color: inner ? other : main,
        shape: "spark",
        gravity: 170,
        drag: 2.1,
        wait: wait + CLIMB,
        life: between(r, 0.9, 1.5),
      } satisfies Bit;
    }),
  ];
}

/** Everything that flies for one completion, or for the last one of the day. */
export function piecesFor(theme: "confetti" | "fireworks", big: boolean, at: Point, { w, h }: Size, colors: readonly string[], r: Random = Math.random): Bit[] {
  const corners = (wait: number) => [
    ...paper({ x: 0, y: h * 0.9 }, 70, 1250, 1, colors, r, wait),
    ...paper({ x: w, y: h * 0.9 }, 70, 1250, -1, colors, r, wait),
  ];
  if (theme === "confetti") return big ? [...paper(at, 50, 620, 0, colors, r), ...corners(0.15)] : paper(at, 46, 620, 0, colors, r);
  if (!big) {
    const sky = { x: Math.min(w - 60, Math.max(60, at.x - 40)), y: Math.max(90, at.y - 230) };
    return [...firework(at, sky, 60, colors, r), ...paper(sky, 26, 380, 0, colors, r, CLIMB)];
  }
  return [
    ...DAY_SHOTS.flatMap((wait, i) => {
      // Left, right, left: never two in the same spot.
      const x = w * (i % 2 ? between(r, 0.55, 0.88) : between(r, 0.12, 0.45));
      return firework({ x: w / 2 + (x - w / 2) * 0.6, y: h }, { x, y: h * between(r, 0.14, 0.45) }, 44, colors, r, wait);
    }),
    ...corners(DAY_SHOTS[DAY_SHOTS.length - 1] + CLIMB),
  ];
}

/** For people who asked their device for less motion: the same picture, standing still, that fades. */
export const standingStill = (bits: Bit[]): Bit[] =>
  step(bits.filter((b) => b.shape !== "rocket").map((b) => ({ ...b, wait: 0 })), 0.22).map((b) => ({ ...b, vx: 0, vy: 0, gravity: 0, spin: 0, age: 0, life: 0.9 }));

/** `dt` seconds later. What's done is gone. */
export function step(bits: Bit[], dt: number): Bit[] {
  const next: Bit[] = [];
  for (const b of bits) {
    if (b.wait > dt) {
      next.push({ ...b, wait: b.wait - dt });
      continue;
    }
    const t = dt - b.wait;
    const age = b.age + t;
    if (age >= b.life) continue;
    const slow = Math.exp(-b.drag * t);
    const vx = b.vx * slow;
    const vy = b.vy * slow + b.gravity * t;
    next.push({ ...b, wait: 0, age, vx, vy, x: b.x + vx * t, y: b.y + vy * t, turn: b.turn + b.spin * t });
  }
  return next;
}

function draw(g: CanvasRenderingContext2D, b: Bit) {
  if (b.wait > 0) return;
  // Whole until the last third, then fading.
  g.globalAlpha = Math.min(1, (1 - b.age / b.life) * 3);
  g.fillStyle = g.strokeStyle = b.color;
  if (b.shape === "spark" || b.shape === "rocket") {
    const tail = b.shape === "rocket" ? 0.05 : 0.045;
    g.lineWidth = b.size;
    g.beginPath();
    g.moveTo(b.x - b.vx * tail, b.y - b.vy * tail);
    g.lineTo(b.x, b.y);
    g.stroke();
    return;
  }
  g.save();
  g.translate(b.x, b.y);
  g.rotate(b.turn * 0.4);
  // Turning over as it falls.
  g.scale(1, Math.cos(b.turn));
  g.beginPath();
  if (b.shape === "peak") {
    g.moveTo(0, -b.size * 0.7);
    g.lineTo(b.size * 0.75, b.size * 0.6);
    g.lineTo(-b.size * 0.75, b.size * 0.6);
  } else g.rect(-b.size / 2, -b.size * 0.32, b.size, b.size * 0.64);
  g.fill();
  g.restore();
}

let bits: Bit[] = [];
let canvas: HTMLCanvasElement | null = null;

/** Adds to whatever is in the air already. */
export function fly(more: Bit[]) {
  bits = [...bits, ...more].slice(-MOST);
  if (canvas) return;
  const el = document.createElement("canvas");
  const g = el.getContext("2d");
  if (!g) return void (bits = []);
  canvas = el;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  el.width = window.innerWidth * scale;
  el.height = window.innerHeight * scale;
  el.ariaHidden = "true";
  el.dataset.celebration = "";
  el.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:70";
  g.scale(scale, scale);
  g.lineCap = "round";
  document.body.append(el);
  let last = performance.now();
  const frame = (now: number) => {
    bits = step(bits, Math.min(0.05, Math.max(0, now - last) / 1000));
    last = now;
    g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const b of bits) draw(g, b);
    if (bits.length > 0) return void requestAnimationFrame(frame);
    el.remove();
    canvas = null;
  };
  requestAnimationFrame(frame);
}
