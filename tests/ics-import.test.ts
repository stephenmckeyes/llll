import { describe, expect, it } from "vitest";

import { MAX_EVENTS, readCalendar } from "@/lib/domain/ics-import";

const wrap = (...events: string[]) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
const event = (uid: string, ...lines: string[]) => ["BEGIN:VEVENT", `UID:${uid}`, ...lines, "END:VEVENT"].join("\r\n");
const read = (ics: string, timeZone = "America/New_York", today = "2026-12-30") => readCalendar(ics, { timeZone, today }).events;
const NY = "DTSTART;TZID=America/New_York:";

describe("one-off events", () => {
  it("reads a name, times, place and link, unfolding long lines", () => {
    const [e] = read(wrap(event("a", "SUMMARY:Dentist\\, check-up with a very long na", " me", `${NY}20270105T093000`, "DTEND;TZID=America/New_York:20270105T101500", "LOCATION:12 Main St\\; Suite 4", "X-GOOGLE-CONFERENCE:https://meet.example/abc", "BEGIN:VALARM", "TRIGGER:-PT10M", "SUMMARY:ignore me", "END:VALARM")));
    expect(e).toEqual({
      uid: "a", name: "Dentist, check-up with a very long name", notes: "12 Main St; Suite 4\nhttps://meet.example/abc",
      rhythm: { type: "single" }, start: "2027-01-05", end: "2027-01-05", time: "09:30", endTime: "10:15", skip: [],
    });
  });
  it("puts times on your own clock", () => {
    const at = (line: string, zone: string) => { const [e] = read(wrap(event("a", "SUMMARY:x", line)), zone); return [e.start, e.time]; };
    expect(at("DTSTART:20270105T020000Z", "America/New_York")).toEqual(["2027-01-04", "21:00"]);
    expect(at("DTSTART;TZID=Pacific Standard Time:20270105T090000", "America/New_York")).toEqual(["2027-01-05", "12:00"]);
    expect(at('DTSTART;TZID="/example.org/America/Chicago":20270105T090000', "America/New_York")).toEqual(["2027-01-05", "10:00"]);
    expect(at("DTSTART:20270105T090000", "Asia/Tokyo")).toEqual(["2027-01-05", "09:00"]);
  });
  it("goes by a made-up zone's own offset", () => {
    const zone = ["BEGIN:VTIMEZONE", "TZID:Custom", "BEGIN:STANDARD", "TZOFFSETTO:-0800", "END:STANDARD", "END:VTIMEZONE"].join("\r\n");
    expect(read(wrap(zone, event("a", "DTSTART;TZID=Custom:20270105T090000")))[0].time).toBe("12:00");
  });
  it("reads all-day and several-day things", () => {
    const [day, trip, now] = read(wrap(
      event("day", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270106"),
      event("trip", "SUMMARY:Trip", "DTSTART;VALUE=DATE:20270110", "DTEND;VALUE=DATE:20270114"),
      event("now", "SUMMARY:Under way", "DTSTART;VALUE=DATE:20261228", "DTEND;VALUE=DATE:20270102")
    )).sort((a, b) => ["day", "trip", "now"].indexOf(a.uid) - ["day", "trip", "now"].indexOf(b.uid));
    expect([day.start, day.end, day.time]).toEqual(["2027-01-05", "2027-01-05", null]);
    expect([trip.start, trip.end]).toEqual(["2027-01-10", "2027-01-13"]);
    expect([now.start, now.end]).toEqual(["2026-12-30", "2027-01-01"]);
  });
  it("handles lengths, late nights and things with no name", () => {
    const [a, b] = read(wrap(event("a", `${NY}20270105T090000`, "DURATION:PT1H30M"), event("b", "SUMMARY:Party", `${NY}20270106T220000`, "DTEND;TZID=America/New_York:20270107T013000")));
    expect([a.name, a.endTime]).toEqual(["Busy", "10:30"]);
    expect([b.start, b.end, b.endTime]).toEqual(["2027-01-06", "2027-01-06", "01:30"]);
  });
  it("leaves out what's over, cancelled or broken", () => {
    expect(read(wrap(
      event("past", `${NY}20261201T090000`),
      event("off", "STATUS:CANCELLED", `${NY}20270105T090000`),
      event("bad", "DTSTART:20271399T090000"),
      event("none", "SUMMARY:No date"),
      event("instance-1-0900@mission", `${NY}20270105T090000`)
    ))).toEqual([]);
    expect(read("not a calendar")).toEqual([]);
  });
});

describe("repeating events", () => {
  const rule = (r: string, start = `${NY}20260105T090000`, ...more: string[]) => read(wrap(event("r", "SUMMARY:Class", start, r, ...more)));
  it("keeps the repeats Mission has, starting at the next one", () => {
    const got = (r: string) => { const [e] = rule(r); return [e.rhythm, e.start, e.end]; };
    expect(got("RRULE:FREQ=DAILY")).toEqual([{ type: "daily" }, "2026-12-30", null]);
    expect(got("RRULE:FREQ=WEEKLY")).toEqual([{ type: "weekdays", days: ["mon"] }, "2027-01-04", null]);
    expect(got("RRULE:FREQ=WEEKLY;BYDAY=FR,MO,WE")).toEqual([{ type: "weekdays", days: ["mon", "wed", "fri"] }, "2026-12-30", null]);
    expect(got("RRULE:FREQ=DAILY;BYDAY=MO,TU")).toEqual([{ type: "weekdays", days: ["mon", "tue"] }, "2027-01-04", null]);
    // Every other Monday since 5 January 2026: 21 December, then 4 January.
    expect(got("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO")).toEqual([{ type: "interval", days: 14 }, "2027-01-04", null]);
  });
  it("stops when the original does", () => {
    expect(rule("RRULE:FREQ=WEEKLY;UNTIL=20270119T235959Z")[0].end).toBe("2027-01-18");
    expect(rule("RRULE:FREQ=DAILY;COUNT=3", `${NY}20261229T090000`)[0]).toMatchObject({ start: "2026-12-30", end: "2026-12-31" });
    expect(rule("RRULE:FREQ=DAILY;COUNT=3")).toEqual([]);
  });
  it("turns the rest into dates for a year", () => {
    const dates = (r: string, start?: string) => rule(r, start).map((e) => e.start);
    expect(dates("RRULE:FREQ=MONTHLY;BYDAY=2TU").slice(0, 3)).toEqual(["2027-01-12", "2027-02-09", "2027-03-09"]);
    expect(dates("RRULE:FREQ=MONTHLY;BYDAY=-1FR").slice(0, 2)).toEqual(["2027-01-29", "2027-02-26"]);
    expect(dates("RRULE:FREQ=MONTHLY;BYMONTHDAY=31").slice(0, 2)).toEqual(["2026-12-31", "2027-01-31"]);
    expect(dates("RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1").slice(0, 2)).toEqual(["2026-12-31", "2027-01-29"]);
    expect(dates("RRULE:FREQ=YEARLY", "DTSTART;VALUE=DATE:19900214")).toEqual(["2027-02-14"]);
    expect(dates("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE").slice(0, 3)).toEqual(["2027-01-04", "2027-01-06", "2027-01-18"]);
    expect(new Set(rule("RRULE:FREQ=MONTHLY;BYDAY=2TU").map((e) => e.uid)).size).toBe(12);
  });
  it("skips cancelled days, and moves the moved one", () => {
    const got = read(wrap(
      event("r", "SUMMARY:Class", `${NY}20270104T090000`, "RRULE:FREQ=WEEKLY", "EXDATE;TZID=America/New_York:20270111T090000"),
      event("r", "SUMMARY:Class (moved)", "RECURRENCE-ID;TZID=America/New_York:20270118T090000", `${NY}20270119T140000`)
    ));
    expect(got.map((e) => [e.uid, e.start, e.time, e.skip])).toEqual([
      ["r", "2027-01-04", "09:00", ["2027-01-11", "2027-01-18"]],
      ["r#2027-01-18", "2027-01-19", "14:00", []],
    ]);
  });
  it("moves weekdays that fall on another day here", () => {
    const [e] = read(wrap(event("r", "DTSTART;TZID=Asia/Tokyo:20270104T080000", "DTEND;TZID=Asia/Tokyo:20270104T090000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE")));
    expect([e.rhythm, e.start, e.time, e.endTime]).toEqual([{ type: "weekdays", days: ["tue", "sun"].reverse() }, "2027-01-03", "18:00", "19:00"]);
  });
  it("goes by the clock as it is now, not when the series began", () => {
    // 1 PM UTC is 9 AM in New York in July and 8 AM in January.
    const [e] = read(wrap(event("r", "DTSTART:20260706T130000Z", "DTEND:20260706T140000Z", "RRULE:FREQ=WEEKLY")));
    expect([e.time, e.endTime]).toEqual(["08:00", "09:00"]);
  });
});

describe("bringing the same calendar in again", () => {
  it("leaves out what's already here", () => {
    const ics = wrap(event("a", `${NY}20270105T090000`), event("b", `${NY}20270106T090000`));
    const got = readCalendar(ics, { timeZone: "America/New_York", today: "2026-12-30", known: ["a", "gone"] });
    expect([got.events.map((e) => e.uid), got.already, got.more]).toEqual([["b"], 1, 0]);
  });
});

describe("big files", () => {
  it("says how many didn't fit, and stays quick", () => {
    const many = Array.from({ length: 5000 }, (_, i) => event(`e${i}`, `SUMMARY:E${i}`, `${NY}20270105T090000`));
    const t = Date.now();
    const got = readCalendar(wrap(...many), { timeZone: "Europe/Paris", today: "2026-12-30" });
    expect([got.events.length, got.more]).toEqual([MAX_EVENTS, 5000 - MAX_EVENTS]);
    expect(Date.now() - t).toBeLessThan(4000);
  });
});
