import { describe, expect, it } from "vitest";
import { layoutWeek, spanFields, type WeekItem } from "@/lib/domain/week-layout";

const mk = (p: Partial<WeekItem> & { id: string; date: string }): WeekItem => ({
  activityId: p.id, name: p.id, time: null, slots: [], tags: [], status: "pending", priority: 2, ...p,
});

describe("layoutWeek", () => {
  it("sorts a day: multi-day, then time, untimed last, pending before done", () => {
    const { days } = layoutWeek("2026-12-21", [
      mk({ id: "untimed", date: "2026-12-22" }),
      mk({ id: "late", date: "2026-12-22", time: "18:00" }),
      mk({ id: "done", date: "2026-12-22", time: "08:00", status: "completed" }),
      mk({ id: "early", date: "2026-12-22", time: "08:00" }),
      mk({ id: "trip", date: "2026-12-22", ...spanFields("single", "2026-12-21", "2026-12-24") }),
    ]);
    expect(days[1].items.map((i) => i.id)).toEqual(["trip", "early", "done", "late", "untimed"]);
    expect(days[1].items[0].spanLabel).toBe("Day 2 of 4");
  });

  it("puts the one priority first, whatever its time", () => {
    const { days } = layoutWeek("2026-12-21", [
      mk({ id: "early", date: "2026-12-22", time: "06:00" }),
      mk({ id: "mine", date: "2026-12-22", top: true }),
    ]);
    expect(days[1].items.map((i) => i.id)).toEqual(["mine", "early"]);
  });

  it("puts overlapping multi-day events in separate lanes and reuses free ones", () => {
    const span = (id: string, from: string, to: string, dates: string[]) =>
      dates.map((date) => mk({ id: `${id}${date}`, activityId: id, date, ...spanFields("single", from, to) }));
    const { spans, laneCount } = layoutWeek("2026-12-21", [
      ...span("a", "2026-12-19", "2026-12-22", ["2026-12-21", "2026-12-22"]),
      ...span("b", "2026-12-22", "2026-12-23", ["2026-12-22", "2026-12-23"]),
      ...span("c", "2026-12-24", "2026-12-30", ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]),
    ]);
    expect(laneCount).toBe(2);
    expect(spans.map((s) => [s.item.activityId, s.lane])).toEqual([["a", 0], ["b", 1], ["c", 0]]);
    expect(spans[0].continuesLeft).toBe(true);
    expect(spans[2]).toMatchObject({ startCol: 3, endCol: 6, continuesRight: true });
  });

  it("only treats a Once that ends later as multi-day", () => {
    expect(spanFields("daily", "2026-12-21", "2026-12-24")).toEqual({});
    expect(spanFields("single", "2026-12-21", "2026-12-21")).toEqual({});
  });
});
