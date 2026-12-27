import { describe, expect, it } from "vitest";

import { ABILITIES, abilitiesOf, abilityFor, abilityNext, abilityStanding, weakLink, type AbilityKey } from "@/lib/domain/abilities";
import { SKILLS, runLevel, type LevelResult } from "@/lib/domain/levels";

const today = "2026-12-25";
const r = (p: Partial<LevelResult>): LevelResult => ({
  id: "a", kind: "run", date: "2026-12-01", distanceM: 5000, timeSec: 1258, climbM: null,
  packKg: null, source: "manual", estimated: false, label: null, adventureId: null, ...p,
});
const at = (results: LevelResult[], k: AbilityKey) => abilityStanding(results, k, today);

describe("abilities", () => {
  it("every skill can be reached from an ability", () => {
    for (const s of SKILLS) expect(abilitiesOf(s.key).length, s.key).toBeGreaterThan(0);
  });
  it("a direct test measures; a longer run only sets a floor below it", () => {
    const fiveK = r({});
    expect(at([fiveK], "aerobic")).toMatchObject({ level: 50, state: "measured" });
    expect(at([fiveK], "anaerobic")?.state).toBe("at_least");
    expect(at([fiveK], "anaerobic")!.level).toBeLessThan(50);
    // Its 200 m pace is below the scale, so it says nothing about power; a fast mile does.
    expect(at([fiveK], "power")).toBeNull();
    expect(at([r({ distanceM: 1609, timeSec: 270 })], "power")?.state).toBe("at_least");
    const quarter = r({ id: "q", distanceM: 400, timeSec: 63 });
    expect(at([fiveK, quarter], "anaerobic")).toMatchObject({ level: 50, state: "measured" });
    // A floor never beats the same pace actually tested over that distance.
    expect(at([fiveK], "anaerobic")!.level).toBe(Math.floor(runLevel(400, (1258 * 400) / 5000)!));
  });
  it("a short sprint says nothing about endurance", () => {
    const s = r({ distanceM: 100, timeSec: 13 });
    expect(at([s], "aerobic")).toBeNull();
    expect(at([s], "anaerobic")).toBeNull();
    expect(at([s], "power")?.state).toBe("measured");
  });
  it("hikes measure muscular endurance, and put a floor under aerobic only when timed", () => {
    const h = r({ kind: "hike", distanceM: 24000, climbM: 1000, timeSec: 6.5 * 3600 });
    expect(at([h], "muscular")).toMatchObject({ level: 50, state: "measured" });
    expect(at([h], "aerobic")?.state).toBe("at_least");
    expect(at([{ ...h, timeSec: null }], "aerobic")).toBeNull();
    expect(at([h], "power")).toBeNull();
    expect(at([{ ...h, distanceM: 4000, climbM: 0, timeSec: 3600 }], "aerobic")).toBeNull();
    // A pack never raises the aerobic floor.
    expect(at([{ ...h, packKg: 20 }], "aerobic")?.level).toBe(at([h], "aerobic")?.level);
  });
  it("marks old results and starting answers for what they are", () => {
    expect(at([r({ date: "2024-01-01" })], "aerobic")?.state).toBe("old");
    const guess = r({ kind: "hike", estimated: true, timeSec: null });
    expect(at([guess], "muscular")?.state).toBe("estimated");
    expect(at([guess], "aerobic")).toBeNull();
  });
  it("suggests a test before the next level, and nothing where nothing is measured", () => {
    const aerobic = abilityFor("aerobic")!;
    expect(abilityNext(aerobic, null, "km")).toBe(aerobic.test);
    expect(abilityNext(aerobic, at([r({})], "aerobic"), "km")).toMatch(/^Level 51: 5K in /);
    expect(abilityNext(abilityFor("strength")!, null, "km")).toBeNull();
  });
  it("never calls missing data the weak link", () => {
    const link = (rs: LevelResult[]) => weakLink(ABILITIES.map((a) => [a.key, at(rs, a.key)]));
    expect(link([r({})])).toBeNull(); // power + anaerobic are only floors
    expect(link([r({}), r({ id: "s", distanceM: 200, timeSec: 40 })])).toBe("power");
  });
});
