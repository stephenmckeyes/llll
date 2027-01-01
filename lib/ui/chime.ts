// The sounds of the Fireworks theme, made on the spot: there's no file to load. Each thing you
// finish in a row is a note higher, and the day's last one plays them all.

import { CLIMB, DAY_SHOTS } from "./confetti";

/** Five notes that sound good in any order, in half steps above the first. */
const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const FIRST = 523.25;
/** The nth in a row, from 0. Stays on the highest. */
export const noteOf = (n: number): number => FIRST * 2 ** (STEPS[Math.min(STEPS.length - 1, Math.max(0, n))] / 12);

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let hush: ReturnType<typeof setTimeout> | undefined;

function ready(): AudioContext | null {
  try {
    if (!ctx) {
      const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return null;
      ctx = new Audio();
      // Plays along with someone's music instead of stopping it, and a phone on silent stays silent.
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "ambient";
      const volume = ctx.createGain();
      volume.gain.value = 0.5;
      // Several at once never get harsh.
      const even = ctx.createDynamicsCompressor();
      volume.connect(even).connect(ctx.destination);
      out = volume;
    }
    void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}
/** Lets go of the speaker once it's quiet. */
function restAfter(seconds: number) {
  clearTimeout(hush);
  hush = setTimeout(() => void ctx?.suspend().catch(() => {}), seconds * 1000);
}

/** Browsers only allow sound that starts with a tap, and a workout is saved a moment after it. */
export function warmUp() {
  if (ctx || !ready()) return;
  restAfter(1);
}

function tone(c: AudioContext, freq: number, at: number, length: number, loud: number, type: OscillatorType = "triangle", to = freq) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, at + length);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(loud, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(out!);
  o.start(at);
  o.stop(at + length + 0.02);
}
/** A bell: the note, and a quieter one above it. */
function bell(c: AudioContext, freq: number, at: number, loud = 0.28, length = 0.6) {
  tone(c, freq, at, length, loud);
  tone(c, freq * 2, at, length * 0.7, loud * 0.35, "sine");
}
/** The soft thump of a firework far off. */
function thump(c: AudioContext, at: number, loud: number) {
  const length = 0.45;
  const noise = c.createBufferSource();
  const data = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
  const samples = data.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
  noise.buffer = data;
  const low = c.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.setValueAtTime(1800, at);
  low.frequency.exponentialRampToValueAtTime(160, at + length);
  const g = c.createGain();
  g.gain.value = loud;
  noise.connect(low).connect(g).connect(out!);
  noise.start(at);
}

export function chime(big: boolean, inARow: number) {
  const c = ready();
  if (!c) return;
  const now = c.currentTime + 0.02;
  if (!big) {
    bell(c, noteOf(inARow), now);
    tone(c, 500, now, CLIMB, 0.035, "sine", 1300);
    thump(c, now + CLIMB, 0.35);
    bell(c, noteOf(inARow + 2), now + CLIMB, 0.22, 0.8);
    return restAfter(2);
  }
  DAY_SHOTS.forEach((t, i) => {
    tone(c, 420 + i * 30, now + t, CLIMB, 0.03, "sine", 1200 + i * 60);
    thump(c, now + t + CLIMB, 0.35);
    bell(c, noteOf(i), now + t + CLIMB, 0.22);
  });
  const end = now + DAY_SHOTS[DAY_SHOTS.length - 1] + CLIMB + 0.3;
  for (const n of [0, 2, 3, 5]) bell(c, noteOf(n), end, 0.18, 1.6);
  restAfter(end - now + 2.5);
}
