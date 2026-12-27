import { describe, expect, it } from "vitest";

import {
  DEFAULT_INVITATION_FILTERS,
  filterInvitations,
  linkParts,
  mapInvitationRow,
  minLevelLabel,
  openInvitations,
  parseMinLevel,
} from "@/lib/domain/invitations";
import { levelInPlainWords, levelsFrom } from "@/lib/domain/levels";

const inv = (over: Record<string, unknown>) =>
  mapInvitationRow({
    id: "i", host_user_id: "h", name: "Hike", rhythm: { type: "single" }, start_date: "2027-01-03",
    location_name: "x", audiences: ["public"], created_at: "2026-12-01", attendee_count: 1, guest_count: 0, ...over,
  });
const none = { hiking: null, sprint: null, middle: null, distance: null, ultra: null };

describe("invitations", () => {
  it("only takes a real skill with a whole level from 1 to 99", () => {
    expect(parseMinLevel("hiking", "35")).toEqual({ skill: "hiking", level: 35 });
    for (const [s, l] of [["hiking", "0"], ["hiking", "100"], ["hiking", ""], ["hiking", "3.5"], ["chess", "5"], [null, null]])
      expect(parseMinLevel(s, l)).toBeNull();
    expect(minLevelLabel(null)).toBe("All levels");
    expect(minLevelLabel({ skill: "distance", level: 40 })).toBe("Distance running 40+");
  });

  it("My level keeps all-level ones and minimums you meet", () => {
    const list = [
      inv({ id: "all" }),
      inv({ id: "ok", min_level: 30, min_level_skill: "hiking" }),
      inv({ id: "high", min_level: 31, min_level_skill: "hiking" }),
      inv({ id: "other", min_level: 5, min_level_skill: "ultra" }),
    ];
    const f = { ...DEFAULT_INVITATION_FILTERS, myLevel: true };
    const ids = (mine: typeof none | { hiking: number }) =>
      filterInvitations(list, f, "me", { ...none, ...mine }).map((i) => i.id);
    expect(ids({ hiking: 30 })).toEqual(["all", "ok"]);
    expect(ids(none)).toEqual(["all"]);
  });

  it("shows ones you can still join or already have, soonest first", () => {
    const list = [
      inv({ id: "later", start_date: "2027-02-01" }),
      inv({ id: "over", start_date: "2026-12-01" }),
      inv({ id: "full", capacity: 2, guest_count: 2, attendee_count: 3 }),
      inv({ id: "fullMine", capacity: 2, guest_count: 2, i_am_going: true }),
      inv({ id: "hostOnly", start_date: "2027-01-05", capacity: 1, guest_count: 0, attendee_count: 1 }),
      inv({ id: "weekly", start_date: "2026-11-01", rhythm: { type: "weekdays", days: [1] } }),
    ];
    expect(openInvitations(list, "2026-12-26").map((i) => i.id)).toEqual(["weekly", "fullMine", "hostOnly", "later"]);
  });

  it("keeps pins and distance to public places only", () => {
    const at = { latitude: 61.2, longitude: -149.9, distance_km: 3 };
    expect(inv({ ...at, location_kind: "public" })).toMatchObject({ latitude: 61.2, distanceKm: 3 });
    for (const k of ["private", "online", undefined])
      expect(inv({ ...at, location_kind: k })).toMatchObject({ latitude: null, longitude: null, distanceKm: null });
  });

  it("links web addresses and nothing else", () => {
    expect(linkParts("Join https://zoom.us/j/1?pwd=a.b, then wait.")).toEqual([
      { text: "Join " },
      { text: "https://zoom.us/j/1?pwd=a.b", href: "https://zoom.us/j/1?pwd=a.b" },
      { text: ", then wait." },
    ]);
    for (const t of ["javascript:alert(1)", "data:text/html,x", "Discord, #runs", "https://"])
      expect(linkParts(t).every((p) => !p.href)).toBe(true);
  });

  it("says a level in plain words, and gives each skill its own", () => {
    expect(levelInPlainWords("hiking", 35, "mi")).toMatch(/^About [\d.]+ mi with [\d,]+ ft of climbing in a day\.$/);
    expect(levelInPlainWords("distance", 40, "mi")).toMatch(/^About a 5K in \d+:\d\d\.$/);
    expect(levelInPlainWords("middle", 40, "km")).toMatch(/^About a mile in/);
    expect(levelsFrom([], "2026-12-26")).toEqual(none);
  });
});
