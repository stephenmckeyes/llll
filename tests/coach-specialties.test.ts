import { describe, expect, it } from "vitest";

import { ABILITIES } from "@/lib/domain/abilities";
import { canFavorite, levelName, specialtyOf } from "@/lib/domain/coach-specialties";
import { HEALTH } from "@/lib/domain/health";
import { SKILLS } from "@/lib/domain/levels";
import { AREAS, LIFTS } from "@/lib/domain/strength";

const leveled = [...ABILITIES, ...SKILLS, ...AREAS, ...LIFTS].map((x) => x.key as string);

describe("level pages", () => {
  it("never share a key", () => {
    const all = [...leveled, ...HEALTH.map((h) => h.key)];
    expect(new Set(all).size).toBe(all.length);
  });
  it("all lead to a kind of coach and have a name", () => {
    for (const key of [...leveled, "sleep", "nutrition"]) {
      expect(specialtyOf(key), key).not.toBeNull();
      expect(levelName(key), key).toBeTruthy();
    }
    expect(specialtyOf("hiking")).toBe("hiking");
    expect(specialtyOf("ultra")).toBe("running");
    expect(specialtyOf("chest")).toBe("strength");
    expect(specialtyOf("balance")).toBe("mobility");
    expect(specialtyOf("nope")).toBeNull();
  });
  it("can be starred, except the ones always on the first page", () => {
    for (const key of leveled) expect(canFavorite(key), key).toBe(true);
    expect(canFavorite("sleep")).toBe(false);
    expect(canFavorite("fitness")).toBe(false);
    expect(canFavorite("nope")).toBe(false);
  });
});
