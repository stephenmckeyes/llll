import { describe, expect, it } from "vitest";
import { BASE_SKILLS, buildSkillTree, consistencyScore, guessSkill, skillOfTag } from "@/lib/domain/skill-tree";

describe("skill tree", () => {
  it("has unique keys, valid parents and no word in two skills", () => {
    const keys = BASE_SKILLS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of BASE_SKILLS) {
      expect(s.key).toMatch(/^[a-z_]{1,30}$/);
      if (s.parent) expect(keys).toContain(s.parent);
    }
    const words = BASE_SKILLS.flatMap((s) => s.words);
    expect(new Set(words).size).toBe(words.length);
  });
  it("matches whole words, the specific skill first", () => {
    expect(guessSkill("Trail Running")).toBe("aerobic");
    expect(guessSkill("Strength training")).toBe("strength");
    expect(guessSkill("Fitness")).toBe("fitness");
    expect(guessSkill("Brunch")).toBeNull();
    expect(guessSkill("Knitting")).toBeNull();
  });
  it("lets the owner override", () => {
    expect(skillOfTag("Running", "none")).toBeNull();
    expect(skillOfTag("Knitting", "mind")).toBe("mind");
    expect(skillOfTag("Running", "gone_key")).toBe("aerobic");
  });
  it("rolls parts up without double counting a week", () => {
    const tree = buildSkillTree([
      { name: "Running", skill: "aerobic", weeks: ["2026-12-07", "2026-12-14"] },
      { name: "Lifting", skill: "strength", weeks: ["2026-12-14"] },
      { name: "Gym", skill: "fitness", weeks: ["2026-12-21"] },
      { name: "Knitting", skill: null, weeks: ["2026-11-02"] },
    ]);
    expect(tree).toHaveLength(5);
    expect(tree[0]).toMatchObject({ key: "fitness", weeks: 3, tags: ["Gym"] });
    expect(tree[0].parts.find((p) => p.key === "aerobic")).toMatchObject({ weeks: 2, tags: ["Running"] });
    expect(tree[1]).toMatchObject({ key: "sleep", weeks: 0, score: 0 });
  });
  it("scores 0–99", () => {
    expect([0, 1, 52, 103, 104, 200].map(consistencyScore)).toEqual([0, 1, 49, 98, 99, 99]);
  });
});
