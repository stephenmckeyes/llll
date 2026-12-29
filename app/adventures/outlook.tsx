// "Ready / Stretch / Not yet" for an adventure, from the viewer's own levels.

import Link from "next/link";

import { formatDistance, type Adventure } from "@/lib/domain/adventures";
import { SKILL_NAME, VERDICT_LABEL, type Outlook, type Verdict } from "@/lib/domain/levels";
import { rangeText, stepRange, type StepMatch } from "@/lib/domain/steps";

const TONE: Record<Verdict, string> = {
  ready: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  stretch: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  not_yet: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

export function VerdictChip({ verdict }: { verdict: Verdict }) {
  return (
    <span className={`rounded px-1.5 py-0.5 font-medium ${TONE[verdict]}`}>
      {VERDICT_LABEL[verdict]}
    </span>
  );
}

function about(sec: number): string {
  const min = sec / 60;
  if (min < 90) return `${Math.max(5, Math.round(min / 5) * 5)} min`;
  return `${Math.round(min / 30) / 2} h`;
}

/** "Small to head-high waves. You're at small waves." */
function compareSteps({ skill, min, max, mine }: StepMatch): string {
  const you = mine === null ? "" : ` You're at ${rangeText(skill, mine)}${max < mine ? ", so expect it to feel easy" : ""}.`;
  return `${stepRange(skill, min, max)}.${you}`;
}

/** What it takes and what you've done, in one or two short sentences. */
function compare(o: Outlook, distUnit: "km" | "mi"): string {
  const you = (text: string | null) => (text ? ` ${text}` : "");
  const day = (n: number) => `As big as a Hiking ${n} day.`;
  if (o.grade) {
    const walk = o.approach;
    return (
      `Climbing ${o.needs} (${o.grade.needs}).` +
      you(o.grade.mine && `You've climbed ${o.grade.mine} clean.`) +
      (walk ? ` The walking: ${day(walk.needs).charAt(0).toLowerCase()}${day(walk.needs).slice(1)}` + you(walk.mine !== null ? `You're ${walk.mine}.` : null) : "")
    );
  }
  if (o.kind === "steps") return compareSteps(o.steps!);
  if (o.kind === "swim")
    return o.longestM
      ? `Your longest swim this past year is ${formatDistance(o.longestM / 1000, distUnit)}. Cold, waves and currents make open water harder than a pool.`
      : "Cold, waves and currents make open water harder than a pool.";
  if (o.kind === "run") return day(o.needs!) + you(o.mine !== null ? `Your runs reach ${o.mine}.` : null);
  if (o.kind === "ski") return day(o.needs!) + you(o.mine !== null ? `Your skis reach ${o.mine}.` : null);
  return `About ${SKILL_NAME[o.skill!]} ${o.needs}.` + you(o.mine !== null ? `You're ${o.mine}.` : null);
}

/** Where to log the result that's missing. */
function missing(o: Outlook): { href: string; text: string } | null {
  switch (o.kind) {
    case "swim":
      return o.longestM ? null : { href: "/levels/swimming", text: "Log a swim to compare" };
    case "climb":
      if (o.mine === null) return { href: "/levels/climbing", text: "Log a climb to compare" };
      return o.approach && o.approach.mine === null ? { href: "/levels/hiking", text: "Log a hike to compare" } : null;
    case "run":
      return o.mine === null ? { href: "/levels/distance", text: "Log a run to compare" } : null;
    case "ski":
      return o.mine === null ? { href: "/levels/skiing", text: "Log a ski to compare" } : null;
    case "steps":
      return null; // said on its own below
    default:
      return o.mine === null ? { href: `/levels/${o.skill}`, text: "Find your level" } : null;
  }
}

export function OutlookSection({
  outlook: o,
  adventure: a,
  distUnit,
}: {
  outlook: Outlook;
  adventure: Adventure;
  distUnit: "km" | "mi";
}) {
  const need = missing(o);
  return (
    <section className="flex flex-col gap-1 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* Once done, whether you're ready is settled. */}
        {o.verdict && !a.doneOn && (
          <span className="text-xs">
            <VerdictChip verdict={o.verdict} />
          </span>
        )}
        <span>
          {compare(o, distUnit)}
          {o.steps && o.kind !== "steps" ? ` ${compareSteps(o.steps)}` : ""}
        </span>
      </p>
      {o.expectedSec !== null && (
        <p className="text-zinc-600 dark:text-zinc-400">
          About {about(o.expectedSec)} at your usual pace.
        </p>
      )}
      {need && (
        <Link href={need.href} className="self-start underline underline-offset-2">
          {need.text}
        </Link>
      )}
      {o.steps && o.steps.mine === null && (
        // Skis and a snowboard share the runs, so there the person picks which.
        <Link
          href={o.steps.skill.category === "downhill" ? "/levels/skills" : `/levels/${o.steps.skill.key}`}
          className="self-start underline underline-offset-2"
        >
          Pick your {o.steps.skill.category === "downhill" ? "skiing or snowboarding" : o.steps.skill.name.toLowerCase()} level
        </Link>
      )}
      {o.steps && <p className="text-zinc-600 dark:text-zinc-400">{o.steps.skill.note}</p>}
      {a.skillNotes && o.kind !== "climb" && o.kind !== "steps" && (
        <p className="text-zinc-600 dark:text-zinc-400">
          That&rsquo;s fitness only; see the skills needed below.
        </p>
      )}
    </section>
  );
}
