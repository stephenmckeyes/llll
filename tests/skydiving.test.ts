import { describe, expect, it } from "vitest";

import { describeRecord, formatFreefall, skydiveRecord, type Skydive } from "@/lib/domain/skydiving";

const e = (over: Partial<Skydive>): Skydive => ({
  id: "x", date: "2026-07-01", jumps: 1, freefallSec: 0, license: null, place: null, adventureId: null, ...over,
});

describe("skydiveRecord", () => {
  it("adds everything up and keeps the highest license", () => {
    const r = skydiveRecord([
      e({ jumps: 3, freefallSec: 150, place: "Skydive Somewhere", adventureId: "a" }),
      e({ jumps: 0, license: "B" }),
      e({ jumps: 60, freefallSec: 2400, license: "A" }),
    ])!;
    expect(r).toEqual({ license: "B", jumps: 63, freefallSec: 2550, next: "C" });
    expect(describeRecord(r)).toBe("B license, 63 jumps, 42 min of freefall");
  });
  it("starts at the A license and ends at D", () => {
    expect(skydiveRecord([])).toBeNull();
    expect(skydiveRecord([e({})])).toMatchObject({ license: null, next: "A" });
    expect(skydiveRecord([e({ license: "D" })])).toMatchObject({ license: "D", next: null });
    expect(describeRecord(skydiveRecord([e({})])!)).toBe("1 jump");
  });
  it("writes freefall time simply", () => {
    expect([45, 60, 3600, 3900, 36000 * 3].map(formatFreefall)).toEqual(["45 sec", "1 min", "1 h", "1 h 5 min", "30 h"]);
  });
});
