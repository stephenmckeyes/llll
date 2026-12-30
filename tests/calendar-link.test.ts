import { describe, expect, it } from "vitest";

import { calendarLink } from "@/lib/domain/calendar-link";

const ok = (u: string) => "url" in calendarLink(u);

describe("calendar links", () => {
  it("takes the three big calendars' own links", () => {
    expect(ok("https://calendar.google.com/calendar/ical/a%40example.com/private-0/basic.ics")).toBe(true);
    expect(ok(" https://outlook.live.com/owa/calendar/1/2/cid-3/calendar.ics ")).toBe(true);
    expect(ok("https://outlook.office365.com/owa/calendar/1/2/calendar.ics")).toBe(true);
    expect(calendarLink("webcal://p01-caldav.icloud.com/published/2/abc")).toEqual({ url: "https://p01-caldav.icloud.com/published/2/abc" });
  });
  it("explains a link to the page instead of the calendar", () => {
    expect(calendarLink("https://calendar.google.com/calendar/u/0/r")).toEqual({ error: expect.stringContaining(".ics") });
    expect(calendarLink("https://outlook.live.com/owa/calendar/1/2/cid-3/index.html")).toEqual({ error: expect.stringContaining("ICS") });
  });
  it("opens nothing else", () => {
    for (const u of [
      "http://calendar.google.com/calendar/ical/a/basic.ics",
      "https://calendar.google.com.evil.test/calendar/ical/a/basic.ics",
      "https://calendar.google.com@evil.test/calendar/ical/a/basic.ics",
      "https://user:pw@calendar.google.com/calendar/ical/a/basic.ics",
      "https://calendar.google.com:8443/calendar/ical/a/basic.ics",
      "https://evilicloud.com/published/2/a",
      "https://127.0.0.1/published/2/a", "https://169.254.169.254/latest/meta-data", "https://localhost/a.ics",
      "file:///etc/passwd", "javascript:alert(1)", "hello", "",
    ]) expect(ok(u), u).toBe(false);
  });
});
