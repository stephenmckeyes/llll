import { describe, expect, it } from "vitest";

import { HAZARDS, cleanHazards, recentHazards, toggleHazard } from "@/lib/domain/adventures";

const today = "2026-12-27";

describe("hazards", () => {
  it("drops unknown ones and repeats, most serious first", () => {
    expect(cleanHazards(["lost", "closed", "lost", "dragons"])).toEqual(["closed", "lost"]);
    expect(cleanHazards(null)).toEqual([]);
  });
  it("tells 'not reporting' from 'no hazards seen'", () => {
    expect(toggleHazard(null, "ice")).toEqual(["ice"]);
    expect(toggleHazard([], "ice")).toEqual(["ice"]);
    expect(toggleHazard(["ice"], "closed")).toEqual(["closed", "ice"]);
    // Taking the last one off is no answer, never "no hazards seen".
    expect(toggleHazard(["ice"], "ice")).toBeNull();
  });
  it("a newer clean report never hides what someone else saw", () => {
    const r = recentHazards(
      [
        { on: "2026-12-26", hazards: [] },
        { on: "2026-12-20", hazards: ["wildlife", "closed"] },
        { on: "2026-12-24", hazards: ["wildlife"] },
        { on: "2026-12-01", hazards: ["avalanche"] },
      ],
      today
    );
    expect(r).toEqual({
      on: "2026-12-26",
      list: [{ hazard: "closed", on: "2026-12-20" }, { hazard: "wildlife", on: "2026-12-24" }],
    });
  });
  it("says nothing without a recent report, and 'none seen' only when one says so", () => {
    expect(recentHazards([{ on: "2026-12-01", hazards: [] }], today)).toBeNull();
    expect(recentHazards([{ on: "2026-12-25", hazards: [] }], today)).toEqual({ on: "2026-12-25", list: [] });
  });
  it("matches the list the database accepts", () => {
    expect(HAZARDS.map((h) => h.key).sort()).toEqual(
      ["avalanche", "blocked", "closed", "ice", "lost", "other", "rockfall", "water", "wildlife"]
    );
  });
});
