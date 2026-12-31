"use client";

// The last slide of a week's review: one adventure near the person's city. It ends in
// "Add it" or "Not this one", so there's nothing to scroll through.

import { format, nextSaturday, parseISO } from "date-fns";
import Link from "next/link";
import { useEffect, useState } from "react";

import { declineAdventure, offeredAdventure, type WeeklyAdventure } from "@/app/actions/weekly-adventure";
import { NewActivityModal } from "@/app/_components/new-activity-modal";
import {
  adventureBasics,
  adventureCalendarNotes,
  adventureEndDate,
  CATEGORY_LABEL,
  neverSolo,
} from "@/lib/domain/adventures";
import { formatDistance } from "@/lib/domain/invitations";
import { adventureWorkout } from "@/app/adventures/adventure-workout";
import type { TagMap } from "@/lib/domain/tags";
import type { PickFit } from "@/lib/domain/weekly-pick";
import { useDistanceUnit } from "@/lib/ui/distance-unit-client";

const FIT: Record<PickFit, string> = {
  ready: "It's at your level.",
  reach: "It's a step past what you've done, so give yourself time to build up to it.",
  easy: "It's a gentle one to start with.",
};
const BUTTON = "flex min-h-12 flex-1 touch-manipulation items-center justify-center rounded-md px-4 text-sm font-medium";
const QUIET = `${BUTTON} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900`;
const STRONG = `${BUTTON} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300`;

export function WeeklyAdventureSlide({
  week,
  pick,
  tagMap,
  today,
}: {
  week: string;
  pick: WeeklyAdventure;
  tagMap: TagMap;
  today: string;
}) {
  const distUnit = useDistanceUnit();
  const [answer, setAnswer] = useState(pick.kind === "pick" ? pick.answer : null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = pick.kind === "pick" ? pick.adventure.id : null;
  useEffect(() => {
    if (id) void offeredAdventure(week, id).catch(() => {});
  }, [week, id]);

  if (pick.kind === "no-city") {
    return (
      <>
        <p>Save the city you live near, and each week ends with one adventure close to it.</p>
        <div className="flex gap-2">
          <Link href="/settings/reviews" className={QUIET}>
            No thanks
          </Link>
          <Link href="/settings/city" className={STRONG}>
            Pick my city
          </Link>
        </div>
      </>
    );
  }

  const a = pick.adventure;
  const [icon, ...kind] = CATEGORY_LABEL[a.category].split(" ");
  const basics = adventureBasics(a, distUnit);
  // The weekend is when most people can go; the form lets them change it.
  const start = format(nextSaturday(parseISO(today)), "yyyy-MM-dd");

  async function decline() {
    setError(null);
    setAnswer("no");
    const r = await declineAdventure(week, a.id).catch(() => ({ error: "Couldn't save that. Try again." }));
    if ("error" in r) {
      setAnswer(null);
      setError(r.error);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <span role="img" aria-label={kind.join(" ")} className="-ml-1 text-5xl leading-none">
          {icon}
        </span>
        <h2 className="text-3xl font-semibold leading-tight tracking-tight">{a.name}</h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          {a.locationLabel}. About {formatDistance(pick.km, distUnit)} from {pick.city.split(",")[0]}.
        </p>
        {basics && <p className="text-lg font-semibold tabular-nums">{basics.replace(" · ", ", ")}</p>}
      </div>
      <p className="max-w-prose">
        {pick.fit && `${FIT[pick.fit]} `}
        {neverSolo(a.category) && "Go with someone who knows it. "}
        Check the weather and that it&apos;s open before you go.{" "}
        <Link href={`/adventures?open=${a.id}`} className="underline underline-offset-2">
          Read more
        </Link>
      </p>
      {answer === null ? (
        <div className="flex gap-2">
          <button type="button" onClick={() => void decline()} className={QUIET}>
            Not this one
          </button>
          <button type="button" onClick={() => setAdding(true)} className={STRONG}>
            Add it
          </button>
        </div>
      ) : (
        <p role="status" className="font-medium">
          {answer === "added" ? "It's on your calendar." : "Okay. There's another next week."}
        </p>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {adding && (
        // A swipe inside the form isn't a swipe to another slide.
        <div onTouchStart={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
          <NewActivityModal
            startDate={start}
            tagMap={tagMap}
            title="Add to my calendar"
            initial={{
              name: a.name.slice(0, 120),
              notes: adventureCalendarNotes(a),
              end_date: adventureEndDate(start, a.estDurationMinutes),
              entry_workout: adventureWorkout(a, distUnit),
            }}
            hidden={{ adventureId: a.id }}
            onClose={() => setAdding(false)}
          />
        </div>
      )}
    </>
  );
}
