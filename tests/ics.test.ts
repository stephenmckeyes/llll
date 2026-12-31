import { describe, expect, it } from "vitest";

import { localDateTimeToUtcStamp } from "@/lib/domain/ics";

describe("a local time in the calendar feed", () => {
  it("is right wherever the server runs", () => {
    expect(localDateTimeToUtcStamp("2027-01-04", "18:00", "America/Anchorage")).toBe("20270105T030000Z");
    expect(localDateTimeToUtcStamp("2027-07-04", "07:30", "Europe/Berlin")).toBe("20270704T053000Z");
  });
  it("is right on the days the clocks change", () => {
    expect(localDateTimeToUtcStamp("2027-03-14", "09:00", "America/Anchorage")).toBe("20270314T170000Z");
    expect(localDateTimeToUtcStamp("2027-11-07", "09:00", "America/Anchorage")).toBe("20271107T180000Z");
  });
  it("without a zone is taken as written", () => {
    expect(localDateTimeToUtcStamp("2027-01-04", "18:00")).toBe("20270104T180000Z");
    expect(localDateTimeToUtcStamp("2027-01-04", "18:00", "Nowhere/Land")).toBe("20270104T180000Z");
  });
});
