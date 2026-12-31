import { describe, expect, it } from "vitest";

import { afterYes, isShareCode, parseShare, shareCode, shareEntries, shareFile, shareGoogle, shareMessage, shareSize, shareWhen, type Share } from "@/lib/domain/share";

const base = { from: { name: "Sam", timezone: "America/Anchorage" }, mine: false, friends: false, adventure: null };
const make = (x: object): Share => {
  const s = parseShare({ ...base, ...x });
  if (!s) throw new Error("didn't parse");
  return s;
};
const now = new Date("2027-01-04T10:00:00Z");

describe("codes", () => {
  it("are twelve letters that can't be mixed up", () => {
    const code = shareCode(new Uint8Array(Array.from({ length: 12 }, (_, i) => i * 21)));
    expect(isShareCode(code)).toBe(true);
    expect(code).not.toMatch(/[01lo]/);
    expect(isShareCode("../etc/passwd")).toBe(false);
  });
});

describe("what it says", () => {
  it("a mission", () => {
    expect(shareMessage(make({ kind: "mission", it: { name: "Run a half marathon", date: "2027-06-12", kind: "run", unit: "mi" } }))).toBe(
      "My Mission: Run a half marathon, Saturday, June 12. Help be my accountability buddy?"
    );
    const s = make({
      kind: "mission",
      adventure: { name: "Wolverine Peak", place: "Anchorage", category: "hike", distance_km: 15.3, climb_m: 1067, minutes: 400, about: null },
      it: { name: "Wolverine Peak", date: "2027-03-27", kind: "hike", size: { distanceM: 15300, climbM: 1067 }, unit: "mi", week: [{ name: "Long hike", rhythm: { type: "weekdays", days: ["sat"] } }] },
    });
    expect(shareSize(s, "mi")).toBe("9.5 mi with 3,500 ft of climb");
    expect(shareMessage(s)).toBe("My Mission: Wolverine Peak, Saturday, March 27. Help be my accountability buddy?");
  });
  it("an activity on set days with a time", () => {
    const s = make({ kind: "activity", it: { name: "Yoga", rhythm: { type: "weekdays", days: ["mon", "wed"] }, times: ["18:00"], date: "2027-01-01", end_date: null } });
    expect(shareWhen(s)).toBe("Mon, Wed, 6:00 PM");
  });
});

describe("on their calendar", () => {
  it("repeats from the next day it falls on, on the clock where you are", () => {
    const s = make({ kind: "activity", it: { name: "Yoga, slow", rhythm: { type: "weekdays", days: ["wed"] }, times: ["18:00"], date: "2026-12-01", end_date: "2027-02-01" } });
    const file = shareFile(s, shareEntries(s, "2027-01-04"), "abcdefghjkmn", "https://x.test/join/a", now);
    expect(file).toContain("DTSTART:20270106T180000\r\n");
    expect(file).toContain("DTEND:20270106T190000\r\n");
    expect(file).toContain("RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270201T235959");
    expect(file).toContain("SUMMARY:Yoga\\, slow");
  });
  it("every few days keeps counting from its own start", () => {
    const s = make({ kind: "activity", it: { name: "Water", rhythm: { type: "interval", days: 3 }, times: [], date: "2027-01-01" } });
    expect(shareEntries(s, "2027-01-05")[0]).toMatchObject({ date: "2027-01-07", rule: "FREQ=DAILY;INTERVAL=3" });
  });
  it("a trip of several days is one long entry", () => {
    const s = make({ kind: "invitation", it: { name: "Trip", rhythm: { type: "single" }, times: ["08:00"], date: "2027-02-05", end_date: "2027-02-07", place_kind: "private", place: "Private place" } });
    const file = shareFile(s, shareEntries(s, "2027-01-04"), "abcdefghjkmn", "u", now);
    expect(file).toContain("DTSTART;VALUE=DATE:20270205\r\nDTEND;VALUE=DATE:20270208");
  });
  it("online is the same moment everywhere, through a clock change", () => {
    const s = make({ kind: "invitation", it: { name: "Call", rhythm: { type: "weekdays", days: ["sun"] }, times: ["09:00"], date: "2027-03-07", end_date: "2027-03-14", place_kind: "online", place: "Online", timezone: "America/Anchorage" } });
    const file = shareFile(s, shareEntries(s, "2027-01-04"), "abcdefghjkmn", "u", now);
    expect(file).toContain("DTSTART:20270307T180000Z");
    expect(file).toContain("DTSTART:20270314T170000Z");
    expect(file).not.toContain("RRULE");
  });
  it("nothing to add when it has no days of its own, or is over", () => {
    expect(shareEntries(make({ kind: "activity", it: { name: "Gym", rhythm: { type: "frequency", count: 3, perCount: 1, perUnit: "weeks" }, date: "2027-01-01" } }), "2027-01-04")).toEqual([]);
    expect(shareEntries(make({ kind: "invitation", it: { name: "Old", rhythm: { type: "single" }, date: "2026-01-01" } }), "2027-01-04")).toEqual([]);
    expect(shareEntries(make({ kind: "friend", it: {} }), "2027-01-04")).toEqual([]);
  });
  it("Google gets the same", () => {
    const s = make({ kind: "activity", it: { name: "Yoga", rhythm: { type: "daily" }, times: ["06:30"], date: "2027-01-01" } });
    const link = shareGoogle(s, shareEntries(s, "2027-01-04"), "https://x.test/join/a")!;
    expect(new URL(link).searchParams.get("dates")).toBe("20270104T063000/20270104T073000");
    expect(new URL(link).searchParams.get("recur")).toBe("RRULE:FREQ=DAILY");
  });
});

describe("saying yes", () => {
  const a = { ref_id: "r", from_id: "f", goal: null, adventure_id: null };
  it("goes to what it was about", () => {
    expect(afterYes({ ...a, kind: "friend" }, null, true)).toBe("/mission/new");
    expect(afterYes({ ...a, kind: "friend" }, null, false)).toBe("/friends/f");
    expect(afterYes({ ...a, kind: "invitation" }, null, true)).toBe("/friends/invitations?open=r");
    expect(afterYes({ ...a, kind: "mission", goal: "Run far", adventure_id: null }, "2027-03-27", true)).toBe("/mission/new?goal=Run+far&date=2027-03-27");
    expect(afterYes({ ...a, kind: "adventure", adventure_id: "x" }, null, true)).toBe("/mission/new?adventure=x");
  });
});
