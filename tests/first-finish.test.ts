import { describe, expect, it } from "vitest";

import { firstFinishes, practiceOf, withFinish } from "@/lib/domain/first-finish";
import { goalOfText, withMinutes } from "@/lib/domain/mission";

const of = (text: string) => firstFinishes(text, goalOfText(text).kind);

describe("goals with no end of their own", () => {
  it("get somewhere to get to first", () => {
    for (const t of ["Learn Spanish", "learn to juggle", "Get fit", "Get stronger", "Learn guitar", "Read more", "sleep better", "Be more patient", "Speak Italian"])
      expect([t, of(t)]).toEqual([t, expect.any(Array)]);
    expect(of("Learn Spanish")).toContain("Hold a 10-minute conversation");
    expect(of("Learn guitar")).toContain("Play one song start to finish");
  });
  it("leave alone what already ends, or is a thing you do on a day", () => {
    for (const t of ["Read 12 books", "Pass the bar exam", "Do a pull-up", "Write a book", "Paint the garage", "Run a marathon", "Skydive", "Learn to surf", "Hike Flattop", "Learn Spanish for my trip"])
      expect([t, of(t)]).toEqual([t, null]);
  });
  it("don't ask twice when a friend sends it with an end", () => {
    expect(of("Learn Spanish (watch a show without subtitles)")).toBeNull();
  });
  it("read well with it, and fit", () => {
    expect(withFinish("Learn Spanish", "Hold a 10-minute conversation")).toBe("Learn Spanish (hold a 10-minute conversation)");
    expect(withFinish("Get smarter", "MCAT over 510")).toBe("Get smarter (MCAT over 510)");
    expect(withFinish("Learn Spanish", "I can order dinner")).toBe("Learn Spanish (I can order dinner)");
    expect(withFinish("Learn Spanish", "  ")).toBe("Learn Spanish");
    expect(withFinish("Learn Spanish", null)).toBe("Learn Spanish");
    expect(withFinish("x".repeat(120), "y".repeat(80)).length).toBeLessThanOrEqual(120);
  });
});

describe("how it's written on the calendar", () => {
  it("names what's practiced when it knows", () => {
    expect(["learn spanish", "Learn ASL", "learn sign language", "get good at guitar", "learn to juggle"].map(practiceOf)).toEqual([
      "Practice Spanish",
      "Practice ASL",
      "Practice sign language",
      "Practice guitar",
      "Practice",
    ]);
  });
  it("says how long, once", () => {
    expect(withMinutes("Practice Spanish", 25)).toBe("Practice Spanish, 25 minutes");
    expect(withMinutes("Longer session", 60)).toBe("Longer session, 1 hour");
    expect(withMinutes("Ride", 150)).toBe("Ride, 2 hours 30 minutes");
    expect(withMinutes("Call home", 0)).toBe("Call home");
    expect(withMinutes("Long run", undefined)).toBe("Long run");
    expect(withMinutes("Spanish for 45 min", 20)).toBe("Spanish for 45 min");
    expect(withMinutes("x".repeat(120), 90).length).toBeLessThanOrEqual(120);
  });
});
