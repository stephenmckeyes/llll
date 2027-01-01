import { describe, expect, it } from "vitest";

import { openDraft, packDraft } from "@/lib/ui/page-draft";

const MIN = 60_000;
const at = "https://example.org/mission/new?goal=learn%20spanish";
const kept = packDraft({ step: "first" }, at, 1, 0);

describe("what's filled in survives the page reloading", () => {
  it("comes back at the same address, whichever way its spaces are written", () => {
    expect(openDraft(kept, at, 1, MIN)).toEqual({ step: "first" });
    expect(openDraft(kept, "https://example.org/mission/new?goal=learn+spanish", 1, MIN)).toEqual({ step: "first" });
  });
  it("stays away from another mission, another day and a version that can't read it", () => {
    expect(openDraft(kept, "https://example.org/mission/new", 1, MIN)).toBeNull();
    expect(openDraft(kept, "https://example.org/mission/new?goal=run", 1, MIN)).toBeNull();
    expect(openDraft(kept, at, 1, 31 * MIN)).toBeNull();
    expect(openDraft(kept, at, 2, MIN)).toBeNull();
    expect(openDraft("{broken", at, 1, MIN)).toBeNull();
    expect(openDraft(null, at, 1, MIN)).toBeNull();
  });
});
