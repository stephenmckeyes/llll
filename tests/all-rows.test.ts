import { describe, expect, it } from "vitest";

import { allRows } from "@/lib/supabase/all-rows";

const table = (n: number) => {
  let asked = 0;
  return {
    asked: () => asked,
    page: async (from: number, to: number) => {
      asked++;
      return { data: Array.from({ length: n }, (_, i) => i).slice(from, Math.min(to + 1, from + 1000)), error: null };
    },
  };
};

describe("allRows", () => {
  it("asks once when everything fits", async () => {
    const t = table(999);
    expect((await allRows(t.page)).data).toHaveLength(999);
    expect(t.asked()).toBe(1);
  });
  it("gets every row, in order, past the limit", async () => {
    for (const n of [1000, 1001, 3252]) {
      const { data } = await allRows(table(n).page);
      expect(data).toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });
  it("reports an error instead of part of the list", async () => {
    const r = await allRows(async (from) =>
      from === 0 ? { data: Array(1000).fill(0), error: null } : { data: null, error: "down" }
    );
    expect(r).toEqual({ data: null, error: "down" });
  });
});
