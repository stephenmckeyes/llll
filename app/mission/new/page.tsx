// /mission/new — "What are you getting ready for?": pick an adventure or say it yourself, and
// it becomes a week on the calendar. ?adventure=<id> starts with that one picked (&as=run for a
// hiking trail they'd run), ?goal= with those words and ?date= with that day (from a friend's
// link, 0135); ?q= is what was typed on Adventures, which shows the races and places that fit
// it first. ?from= is where they came from, for the back arrow. New people
// land here right after signing up, so it's also how they learn the app.

import { getSocialOverview } from "@/app/actions/friends";
import { getMyCertificates } from "@/app/actions/kit";
import { getMyLevelResults } from "@/app/actions/levels";
import { getAdventureCatalog } from "@/app/actions/adventures";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { asRun, goodRun } from "@/lib/domain/good-run";
import { certificateName, lackingCertificates } from "@/lib/domain/kit";
import { ENDURANCE, knownStart } from "@/lib/domain/mission";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { readHomeCity } from "@/lib/supabase/home-city";
import type { Rhythm } from "@/lib/validators/rhythm";

import { Planner, type PlaceOption } from "./planner";

/** Where the back arrow goes, by `?from=`. Anything else: the calendar. */
const FROM: Record<string, { href: string; label: string }> = {
  adventures: { href: "/adventures", label: "Adventures" },
  levels: { href: "/levels", label: "Levels" },
  mission: { href: "/mission", label: "My mission" },
};

export default async function NewMissionPage({ searchParams }: { searchParams: Promise<Record<"adventure" | "goal" | "q" | "date" | "as" | "from", string | string[] | undefined>> }) {
  const [{ supabase, user, profile }, { adventure, goal, q, date, as, from }] = await Promise.all([requireOnboardedUser(), searchParams]);
  const today = todayInTimeZone(profile.timezone);
  const back = typeof from === "string" && Object.hasOwn(FROM, from) ? FROM[from] : null;
  const [catalog, certificates, results, city, social, { data: mine }] = await Promise.all([
    getAdventureCatalog(),
    getMyCertificates(),
    getMyLevelResults(),
    readHomeCity(),
    getSocialOverview(),
    supabase
      .from("activities")
      .select("id, name, rhythm")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .is("mission_id", null)
      .neq("rhythm->>type", "single")
      .order("name")
      .limit(40),
  ]);
  const places: PlaceOption[] = catalog.adventures
    .filter((a) => a.status === "approved")
    .map((a) => (as === "run" && a.id === adventure && a.category === "hike" ? asRun(a) : a))
    .map((a) => ({
      id: a.id,
      name: a.name,
      category: a.category,
      place: a.locationLabel,
      lat: a.lat,
      lng: a.lng,
      distanceKm: a.distanceKm,
      elevationGainM: a.elevationGainM,
      estDurationMinutes: a.estDurationMinutes,
      eventUrl: a.eventUrl,
      eventOn: a.eventOn,
      races: a.races,
      goodRun: goodRun(a),
      done: a.doneOn !== null,
      needs: lackingCertificates(a, certificates, today).map((kind) => certificateName({ kind })),
    }));
  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <Planner
        places={places}
        initialCity={city}
        known={Object.fromEntries(ENDURANCE.map((k) => [k, knownStart(results, k, today)]))}
        friends={social.filter((s) => s.status === "accepted").map((s) => ({ id: s.otherId, name: s.otherDisplayName || s.otherUsername || "A friend" }))}
        existing={((mine ?? []) as Array<{ id: string; name: string; rhythm: Rhythm }>).map((a) => ({ id: a.id, name: a.name, often: summarizeRhythm(a.rhythm) }))}
        today={today}
        initialAdventure={typeof adventure === "string" ? adventure : null}
        initialGoal={typeof goal === "string" ? goal.trim().slice(0, 120) : ""}
        initialText={typeof q === "string" ? q.trim().slice(0, 120) : ""}
        // Back to the adventure itself when that's what was open.
        from={back && from === "adventures" && typeof adventure === "string" ? { ...back, href: `/adventures?open=${encodeURIComponent(adventure)}` } : back}
        initialDate={typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today ? date : null}
      />
    </main>
  );
}
