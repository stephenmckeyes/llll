import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { addDays } from "@/lib/domain/mission";
import { QUOTES, WHEN, quoteFor, whenFor, type When } from "@/lib/domain/quotes";
import { periodOf, type Cadence, type Review } from "@/lib/domain/reviews";

const review = (day: string, rate: number, prev: number | null, x: { planned?: number; adventures?: number; cadence?: Cadence } = {}): Review => {
  const planned = x.planned ?? 20;
  return {
    period: periodOf(x.cadence ?? "week", day),
    open: false,
    total: { done: Math.round((planned * rate) / 100), planned, missed: 0, unmarked: 0, prev: prev === null ? null : { done: prev, planned: 100 }, activeDays: 5, fullDays: 2, days: 7 },
    adventures: Array.from({ length: x.adventures ?? 1 }, () => ({ name: "Hike", date: day })),
  } as unknown as Review;
};

describe("quotes", () => {
  it("fit how it went", () => {
    const on = (rate: number, prev: number | null, x = {}) => whenFor(review("2027-02-10", rate, prev, x));
    expect([on(0, 50), on(70, 30), on(40, 45), on(60, 80), on(75, 60), on(90, 90), on(70, 70), on(70, null)]).toEqual(["start", "comeback", "low", "fell", "rose", "great", "steady", "steady"]);
    expect(on(40, 45, { planned: 70 })).toBe("full");
  });
  it("turn to going outside now and then without an adventure, unless it was a hard one", () => {
    const over = (rate: number, adventures: number) =>
      Array.from({ length: 52 }, (_, i) => quoteFor(review(addDays("2027-01-04", i * 7), rate, rate, { adventures })).when).filter((x) => x === "outside").length;
    expect(over(80, 0)).toBeGreaterThan(5);
    expect([over(80, 1), over(30, 0)]).toEqual([0, 0]);
  });
  it("know the time of year, once a year each", () => {
    for (const year of [2027, 2028, 2029, 2030, 2031, 2032]) {
      const seen: When[] = [];
      for (let d = periodOf("week", `${year}-01-10`).start; d < `${year + 1}-01-05`; d = addDays(d, 7)) seen.push(whenFor(review(d, 70, 70)));
      for (const s of ["spring", "autumn", "thanks", "newyear"] as const) expect(seen.filter((x) => x === s), `${s} ${year}`).toHaveLength(1);
      expect(seen.filter((x) => x === "christmas").length, `christmas ${year}`).toBeLessThanOrEqual(1);
    }
    const december = review("2027-12-10", 70, 70, { cadence: "month" });
    expect(whenFor(december)).toBe("newyear");
    expect(quoteFor(december).text).not.toBe(quoteFor(review("2027-12-28", 70, 70)).text);
    expect(whenFor(review("2027-12-10", 70, 70, { cadence: "quarter" }))).toBe("steady");
    expect(whenFor(review("2027-12-10", 20, 70, { cadence: "year" }))).toBe("year");
  });
  it("don't come back within a month, and hardly ever more than three times a year", () => {
    // Years of weeks that come and go the way real ones do, and ones that never change.
    const rates = [70, 72, 88, 91, 60, 45, 66, 80, 86, 40, 30, 62, 75, 77, 90, 92, 55, 58];
    for (const rateAt of [(i: number) => rates[i % rates.length], (i: number) => rates[(i * 7) % rates.length], () => 70, () => 90, () => 40]) {
      const last = new Map<string, number>();
      const count = new Map<string, number>();
      for (let i = 0; i < 52 * 4; i++) {
        const { text, when } = quoteFor(review(addDays("2027-01-04", i * 7), rateAt(i), i ? rateAt(i - 1) : null, { adventures: i % 5 ? 0 : 1 }));
        if (last.has(text)) expect(i - last.get(text)!, `${when}: ${text}`).toBeGreaterThanOrEqual(4);
        last.set(text, i);
        count.set(text, (count.get(text) ?? 0) + 1);
      }
      expect(Math.max(...count.values()) / 4).toBeLessThanOrEqual(4);
      expect([...count.values()].filter((n) => n / 4 > 3.25).length).toBeLessThanOrEqual(2);
    }
  });
  it("are enough for every situation, each in every fourth, and never the same line twice", () => {
    for (const w of Object.keys(WHEN) as When[]) expect(QUOTES.some((x) => x.when === w), w).toBe(true);
    for (const w of ["start", "comeback", "fell", "low", "full", "rose", "great", "steady", "outside"] as const)
      expect(new Set(QUOTES.flatMap((x, i) => (x.when === w ? [i % 4] : []))).size, w).toBe(4);
    expect(new Set(QUOTES.map((x) => x.text)).size).toBe(QUOTES.length);
  });
  it("are all in the list for reading", () => {
    const doc = readFileSync("docs/QUOTES.md", "utf8");
    for (const x of QUOTES) expect(doc, x.text).toContain(`| ${x.text} | ${x.by} | `);
    for (const w of Object.values(WHEN)) expect(doc).toContain(w);
  });
});
