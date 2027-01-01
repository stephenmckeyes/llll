import { describe, expect, it } from "vitest";

import { lastToday } from "@/lib/domain/last-today";
import { themeOf } from "@/lib/ui/celebrate";
import { noteOf } from "@/lib/ui/chime";
import { colorsFor, MOST, piecesFor, standingStill, step } from "@/lib/ui/confetti";

const phone = { w: 390, h: 844 };
const button = { x: 340, y: 500 };
const colors = colorsFor(false);

describe("themes", () => {
  it("starts everyone on confetti, which is silent", () => {
    expect(themeOf(null)).toBe("confetti");
    expect(themeOf("nonsense")).toBe("confetti");
    expect(themeOf("fireworks")).toBe("fireworks");
    expect(themeOf("plain")).toBe("plain");
  });
});

describe("what flies", () => {
  it("starts where you tapped", () => {
    const bits = piecesFor("confetti", false, button, phone, colors);
    expect(bits.length).toBeGreaterThan(20);
    expect(bits.every((b) => b.x === button.x && b.y === button.y && b.wait === 0)).toBe(true);
  });
  it("is over in a few seconds, and never too much for a phone", () => {
    for (const theme of ["confetti", "fireworks"] as const)
      for (const big of [false, true]) {
        let bits = piecesFor(theme, big, button, phone, colors);
        expect(bits.length).toBeLessThanOrEqual(MOST);
        let t = 0;
        while (bits.length > 0 && t < 10) {
          bits = step(bits, 1 / 60);
          t += 1 / 60;
        }
        expect(t).toBeLessThan(big ? 5.5 : 2.5);
      }
  });
  it("makes the day's last one bigger", () => {
    for (const theme of ["confetti", "fireworks"] as const)
      expect(piecesFor(theme, true, button, phone, colors).length).toBeGreaterThan(piecesFor(theme, false, button, phone, colors).length * 3);
  });
  it("opens a firework on the screen, even from a button at the edge", () => {
    for (const at of [{ x: 2, y: 20 }, { x: 389, y: 840 }]) {
      const sparks = piecesFor("fireworks", false, at, phone, colors).filter((b) => b.shape === "spark");
      expect(sparks[0].x).toBeGreaterThanOrEqual(60);
      expect(sparks[0].x).toBeLessThanOrEqual(330);
      expect(sparks[0].y).toBeGreaterThanOrEqual(90);
    }
  });
  it("falls back down", () => {
    const [b] = piecesFor("confetti", false, button, phone, colors, () => 0.5);
    expect(b.vy).toBeLessThan(0);
    let bits = [b];
    for (let i = 0; i < 50; i++) bits = step(bits, 1 / 60);
    expect(bits[0].vy).toBeGreaterThan(0);
  });
  it("stands still for people who asked for less motion, and is spread out", () => {
    for (const theme of ["confetti", "fireworks"] as const) {
      const bits = standingStill(piecesFor(theme, false, button, phone, colors));
      expect(bits.length).toBeGreaterThan(20);
      expect(bits.some((b) => Math.hypot(b.x - bits[0].x, b.y - bits[0].y) > 40)).toBe(true);
      const later = step(bits, 0.3);
      expect(later.map((b) => [b.x, b.y, b.turn])).toEqual(bits.map((b) => [b.x, b.y, b.turn]));
      expect(step(later, 1)).toEqual([]);
    }
  });
  it("has no blue in sleep mode", () => {
    for (const c of colorsFor(true)) expect(parseInt(c.slice(5), 16)).toBeLessThan(0x60);
  });
});

describe("the sound", () => {
  it("climbs with each one in a row, and stops at the top", () => {
    const notes = Array.from({ length: 15 }, (_, i) => noteOf(i));
    for (let i = 1; i < 11; i++) expect(notes[i]).toBeGreaterThan(notes[i - 1]);
    expect(notes[14]).toBe(notes[10]);
    expect(notes[14]).toBeLessThan(2200);
  });
});

describe("the last one today", () => {
  const today = "2026-12-31";
  const on = (id: string, type = "daily", scheduled_for = today) => ({ id, scheduled_for, activity: { rhythm: { type } } });
  const none = { completed: 0, missed: 0 };
  const done = (...ids: string[]) => new Map(ids.map((id) => [id, "completed" as const]));
  it("is the one left when the rest is done", () => {
    expect(lastToday(today, [on("a"), on("b")], done("a"), none)).toBe("b");
    expect(lastToday(today, [on("a")], done(), { completed: 2, missed: 0 })).toBe("a");
  });
  it("isn't when more is left, or it was the only thing", () => {
    expect(lastToday(today, [on("a"), on("b"), on("c")], done("a"), none)).toBeNull();
    expect(lastToday(today, [on("a")], done(), none)).toBeNull();
    expect(lastToday(today, [on("a"), on("b")], done("a", "b"), none)).toBeNull();
  });
  it("isn't when something was missed", () => {
    expect(lastToday(today, [on("a")], done(), { completed: 2, missed: 1 })).toBeNull();
    expect(lastToday(today, [on("a"), on("b"), on("c")], new Map([["a", "completed"], ["b", "missed"]] as const), none)).toBeNull();
  });
  it("leaves out what has all week, and what's from another day", () => {
    expect(lastToday(today, [on("a"), on("b"), on("w", "frequency"), on("old", "single", "2026-12-28")], done("a"), none)).toBe("b");
    expect(lastToday(today, [on("a"), on("w", "frequency")], done("a"), none)).toBeNull();
  });
});
