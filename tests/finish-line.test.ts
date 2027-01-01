import { describe, expect, it } from "vitest";

import { besideName, doesEach, finishLine, finishNotes, inCapitals, minutesIn, practiceOf, sayFinish } from "@/lib/domain/finish-line";
import { goalDay, goalOfText, MISSION_KINDS, parseMissionPlan, withMinutes } from "@/lib/domain/mission";

const of = (text: string, unit: "mi" | "km" = "mi") => finishLine(text, goalOfText(text), unit);

describe("where a goal ends", () => {
  it("is asked when the goal doesn't say, with something to pick", () => {
    for (const t of ["Learn Spanish", "learn to juggle", "Get fit", "Get stronger", "Learn guitar", "Read more", "sleep better", "Speak Italian", "start running", "Learn to surf", "Hike more", "swim", "Go skydiving"])
      expect([t, of(t).said, of(t).offers.length > 0]).toEqual([t, null, true]);
    expect(of("Learn Spanish").offers).toContain("Hold a 10-minute conversation in Spanish");
    expect(of("learn asl").offers[0]).toBe("Hold a 10-minute conversation in ASL");
    expect(of("Learn guitar").offers).toContain("Play one song start to finish");
    expect(of("Climb Denali").offers[0]).toBe("Get to the top");
    // Nothing sensible to offer: their own words, or none.
    expect(of("Be more patient")).toMatchObject({ said: null, offers: [] });
    expect(of("Visit Japan")).toMatchObject({ said: null, offers: ["Finish it"] });
  });
  it("is picked for them when the goal says it", () => {
    for (const [t, said] of [
      ["Run a half marathon", "Finish it"],
      ["Olympic triathlon", "Finish it"],
      ["Hike 12 miles", "Finish it"],
      ["Write a book", "Finish it"],
      ["My sister's wedding", "Finish it"],
      ["Pass the bar exam", "Pass it"],
      ["Read 12 books", "Hit that number"],
      ["Do 20 pull-ups", "Hit that number"],
      ["Hold a plank for 2 minutes", "Hit that number"],
    ])
      expect([t, of(t).said]).toEqual([t, said]);
    expect(of("Run a half marathon").own.label).toBe("Beat a time");
    expect(of("Hike 12 miles").own.label).toBe("Something else");
  });
  it("isn't how long or how often you do it", () => {
    for (const t of ["Study 20 minutes", "Study Spanish 20 minutes a day", "Meditate 10 minutes", "Run 3 times a week", "Get fit in 2027", "Walk 30 min per day", "Read every day in 2027"]) expect([t, of(t).said]).toEqual([t, null]);
    expect(of("Walk every day for a month").said).toBe("Finish it");
    expect(of("Meditate 10 minutes a day").offers).toEqual([]);
  });
  it("leaves what they'd do each day for the week", () => {
    const does = (t: string) => doesEach(t, goalOfText(t).kind);
    expect(["Study 20 minutes", "Study Spanish 20 minutes a day", "Meditate for 10 minutes", "Run 3 times a week", "Read every day in 2027"].map(does)).toEqual(["Study", "Study Spanish", "Meditate", "Run", "Read"]);
    for (const t of ["Learn Spanish", "Run a half marathon", "Read 12 books", "Hold a plank for 2 minutes", "Be more patient", "Get fit in 2027"]) expect([t, does(t)]).toEqual([t, null]);
  });
  it("is spelled the way they'd spell it", () => {
    expect(["learn spanish", "asl", "éclairs", "Talk to my french in-laws"].map(inCapitals)).toEqual(["Learn Spanish", "ASL", "Éclairs", "Talk to my French in-laws"]);
  });
  it("is done once an adventure is", () => {
    const hike = { kind: "hike" as const, size: null };
    expect(finishLine("Crow Pass", hike, "mi", { race: false })).toMatchObject({ said: "Finish it", own: { label: "Something else" } });
    expect(finishLine("Chicago Marathon", goalOfText("marathon"), "mi", { race: true })).toMatchObject({ said: "Finish it", own: { label: "Beat a time" } });
  });
  it("offers distances the week can build up to, in both units", () => {
    for (const kind of ["run", "bike", "swim", "ski", "hike"] as const)
      for (const unit of ["mi", "km"] as const) {
        const offers = finishLine("more", { kind, size: null }, unit).offers;
        // A first length of the pool is too short to grow toward; the rest all are.
        for (const o of offers.filter((x) => !/\b25 (yards|m)\b/.test(x))) expect([o, goalOfText(o).kind, goalOfText(o).size !== null]).toEqual([o, kind, true]);
      }
  });
  it("has an answer for every kind", () => {
    for (const kind of MISSION_KINDS) {
      const l = finishLine("something", { kind, size: null }, "mi");
      expect([kind, l.said !== null || l.offers.length > 0]).toEqual([kind, true]);
    }
  });
});

describe("the day it ends, on the calendar", () => {
  const day = (name: string, finish: string | null = null, adventure = false) => {
    const byFinish = finish ? goalOfText(finish) : null;
    return goalDay({ name, finish, adventure, ...(byFinish?.size ? byFinish : goalOfText(name)) });
  };
  it("says it's the goal, unless it's what you do that day", () => {
    expect(day("Learn Spanish", "Hold a 10-minute conversation")).toEqual({ name: "Goal: Learn Spanish", onDay: false });
    expect(day("Run a half marathon", "Under 2 hours")).toEqual({ name: "Run a half marathon", onDay: true });
    expect(day("Pass the bar exam")).toEqual({ name: "Pass the bar exam", onDay: true });
    expect(day("Crow Pass", null, true)).toEqual({ name: "Crow Pass", onDay: true });
    expect(day("Get fit", "run a 5K")).toEqual({ name: "Run a 5K", onDay: true });
    expect(day("x".repeat(120)).name).toHaveLength(120);
  });
  it("keeps the finish line on top of its notes, once", () => {
    expect(finishNotes("Under 2 hours", "Race day")).toBe("Finish line: Under 2 hours\n\nRace day");
    expect(finishNotes("Under 3 hours", "Finish line: Under 2 hours\n\nRace day")).toBe("Finish line: Under 3 hours\n\nRace day");
    expect(finishNotes(null, "Finish line: Under 2 hours")).toBeNull();
    expect(finishNotes(null, "Mine")).toBe("Mine");
    expect(finishNotes(null, null)).toBeNull();
  });
  it("isn't said twice", () => {
    expect(besideName("Learn guitar", " Play for friends ")).toBe("Play for friends");
    expect(besideName("Play for friends", "play for friends")).toBeNull();
    expect(besideName("Learn guitar", " ")).toBeNull();
  });
  it("is said in one line", () => {
    expect(sayFinish("Hold a 10-minute conversation", "Mar 31", false)).toBe("Hold a 10-minute conversation by Mar 31");
    expect(sayFinish("Under 2 hours", "Oct 4", true)).toBe("Under 2 hours, on Oct 4");
    expect(sayFinish(null, "Oct 4", true)).toBe("On Oct 4");
    expect(sayFinish("Play for friends", null, false)).toBe("Play for friends");
    expect(sayFinish(null, null, false)).toBe("");
  });
  it("reads a mission saved before there were finish lines", () => {
    expect(parseMissionPlan({ kind: "learn", size: null, from: null, longId: null, unit: "mi" })?.finish).toBeNull();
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
  it("takes how long from their own words", () => {
    expect(["Study 45 minutes a day", "Study Spanish 1 hour", "a 20-min walk", "Read 12 books", "Learn Spanish", "study 900 minutes"].map(minutesIn)).toEqual([45, 60, 20, null, null, null]);
  });
});
