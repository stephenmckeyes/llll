import { describe, expect, it } from "vitest";

import { datesToAdd } from "@/lib/domain/backfill";
import { generateInstances } from "@/lib/domain/rhythms";

const weekly = { type: "frequency", count: 3, perCount: 1, perUnit: "weeks" } as const;
const base = { start_date: "2026-01-01", end_date: null };

describe("topping up repeats keeps their beat", () => {
  it("carries on every other day from the last one", () => {
    expect(
      datesToAdd({ ...base, rhythm: { type: "interval", days: 2 } }, "2026-01-31", "2026-01-10", "2026-02-06")
    ).toEqual(["2026-02-02", "2026-02-04", "2026-02-06"]);
  });
  it("starts the next week when the last one ends, and adds nothing before then", () => {
    expect(datesToAdd({ ...base, rhythm: weekly }, "2026-01-29", "2026-01-10", "2026-02-13")).toEqual([
      "2026-02-05",
      "2026-02-12",
    ]);
    expect(datesToAdd({ ...base, rhythm: weekly }, "2026-01-29", "2026-01-10", "2026-02-04")).toEqual([]);
  });
  it("counts from the start date when nothing is ahead", () => {
    expect(datesToAdd({ ...base, rhythm: weekly }, null, "2026-01-10", "2026-01-23")).toEqual(["2026-01-15", "2026-01-22"]);
    expect(datesToAdd({ ...base, rhythm: { type: "interval", days: 3 } }, null, "2026-01-09", "2026-01-14")).toEqual([
      "2026-01-10",
      "2026-01-13",
    ]);
  });
  it("still fills daily and weekday rhythms, and stops at the end date", () => {
    expect(datesToAdd({ ...base, rhythm: { type: "daily" } }, "2026-01-31", "2026-01-10", "2026-02-02")).toEqual([
      "2026-02-01",
      "2026-02-02",
    ]);
    expect(
      datesToAdd({ start_date: "2026-01-01", end_date: "2026-02-01", rhythm: { type: "daily" } }, "2026-01-31", "2026-01-10", "2026-03-01")
    ).toEqual(["2026-02-01"]);
  });
  it("keeps a group's rhythm on its start date whenever it's topped up", () => {
    const on = (today: string) =>
      generateInstances({ type: "interval", days: 2 }, { from: today, to: "2026-01-10" }, { anchor: "2026-01-01" }).map((i) => i.scheduledFor);
    expect(on("2026-01-06")).toEqual(["2026-01-07", "2026-01-09"]);
    expect(on("2026-01-07")).toEqual(["2026-01-07", "2026-01-09"]);
  });
});
