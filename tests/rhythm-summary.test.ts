// Tests for the categorical rhythm label used in the Grid view's
// "Type" column. The buckets are user-spec: Multi / Daily / Set days /
// Flexible.

import { describe, expect, it } from "vitest";

import { rhythmCategoryLabel } from "@/lib/domain/rhythm-summary";

describe("rhythmCategoryLabel — Grid type-column buckets", () => {
  it("single → Once (singles are filtered out of the grid; defensive)", () => {
    expect(rhythmCategoryLabel({ type: "single" })).toBe("Once");
  });

  it("daily → Daily", () => {
    expect(rhythmCategoryLabel({ type: "daily" })).toBe("Daily");
  });

  it("weekdays → Set days", () => {
    expect(
      rhythmCategoryLabel({ type: "weekdays", days: ["mon", "wed", "fri"] })
    ).toBe("Set days");
  });

  it("interval=1 → Daily (collapsed since every-1-day == daily)", () => {
    expect(rhythmCategoryLabel({ type: "interval", days: 1 })).toBe("Daily");
  });

  it("interval=N (N>1) → Set days, since they're fixed", () => {
    expect(rhythmCategoryLabel({ type: "interval", days: 3 })).toBe(
      "Set days"
    );
    expect(rhythmCategoryLabel({ type: "interval", days: 14 })).toBe(
      "Set days"
    );
  });

  it("frequency 1× per day → Daily", () => {
    expect(
      rhythmCategoryLabel({
        type: "frequency",
        count: 1,
        perCount: 1,
        perUnit: "days",
      })
    ).toBe("Daily");
  });

  it("frequency 3× per day → Multi daily (auto-multi-daily)", () => {
    // The form converts "Daily + multi times" to a frequency rhythm
    // with perUnit=days perCount=1 count=N. The label collapses both
    // shapes into "Multi daily".
    expect(
      rhythmCategoryLabel({
        type: "frequency",
        count: 3,
        perCount: 1,
        perUnit: "days",
      })
    ).toBe("Multi daily");
  });

  it("frequency 3× per week → Flexible", () => {
    expect(
      rhythmCategoryLabel({
        type: "frequency",
        count: 3,
        perCount: 1,
        perUnit: "weeks",
      })
    ).toBe("Flexible");
  });

  it("frequency 2× per 3 weeks → Flexible", () => {
    expect(
      rhythmCategoryLabel({
        type: "frequency",
        count: 2,
        perCount: 3,
        perUnit: "weeks",
      })
    ).toBe("Flexible");
  });
});

describe("rhythmCategoryLabel — Multi prefix from scheduled_times", () => {
  it("single time → base label only", () => {
    expect(rhythmCategoryLabel({ type: "daily" }, ["09:00"])).toBe("Daily");
  });

  it("daily + multi times → Multi daily", () => {
    expect(
      rhythmCategoryLabel({ type: "daily" }, ["09:00", "18:00"])
    ).toBe("Multi daily");
  });

  it("weekdays + multi times → Multi set days", () => {
    expect(
      rhythmCategoryLabel(
        { type: "weekdays", days: ["mon", "wed"] },
        ["08:00", "20:00"]
      )
    ).toBe("Multi set days");
  });

  it("interval=3 + multi times → Multi set days", () => {
    expect(
      rhythmCategoryLabel({ type: "interval", days: 3 }, ["08:00", "20:00"])
    ).toBe("Multi set days");
  });

  it("3× per week (frequency) + multi times → Multi flexible", () => {
    expect(
      rhythmCategoryLabel(
        { type: "frequency", count: 3, perCount: 1, perUnit: "weeks" },
        ["08:00", "20:00"]
      )
    ).toBe("Multi flexible");
  });

  it("frequency-day-multi (the converted Daily+multi) → Multi daily even with empty times", () => {
    expect(
      rhythmCategoryLabel({
        type: "frequency",
        count: 2,
        perCount: 1,
        perUnit: "days",
      })
    ).toBe("Multi daily");
  });
});
