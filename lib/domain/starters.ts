// First activities for someone with an empty calendar. A tap opens the Add Activity form
// with it filled in, so the first one is a tap and a save.

import type { Rhythm } from "@/lib/validators/rhythm";

export const STARTERS: Array<{ key: string; emoji: string; name: string; often: string; rhythm: Rhythm }> = [
  { key: "walk", emoji: "🚶", name: "Walk 30 minutes", often: "Every day", rhythm: { type: "daily" } },
  { key: "workout", emoji: "🏋️", name: "Work out", often: "Mon, Wed, Fri", rhythm: { type: "weekdays", days: ["mon", "wed", "fri"] } },
  { key: "read", emoji: "📖", name: "Read 10 minutes", often: "Every day", rhythm: { type: "daily" } },
  { key: "call", emoji: "☎️", name: "Call family", often: "Every Sunday", rhythm: { type: "weekdays", days: ["sun"] } },
];
