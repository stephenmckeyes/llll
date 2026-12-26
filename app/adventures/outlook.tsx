// "Ready / Stretch / Not yet" for an adventure, from the viewer's own levels.

import Link from "next/link";

import { SKILL_LABEL, type Adventure } from "@/lib/domain/adventures";
import { VERDICT_LABEL, type Outlook, type Verdict } from "@/lib/domain/levels";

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

export function OutlookSection({ outlook: o, adventure: a }: { outlook: Outlook; adventure: Adventure }) {
  const technical = a.skillLevel !== "beginner" || !!a.skillNotes;
  return (
    <section className="flex flex-col gap-1 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {o.verdict && (
          <span className="text-xs">
            <VerdictChip verdict={o.verdict} />
          </span>
        )}
        <span>
          {o.kind === "hike"
            ? `About Hiking ${o.needs}.${o.mine !== null ? ` You're ${o.mine}.` : ""}`
            : o.mine !== null
              ? `As big as a Hiking ${o.needs} day. Your runs reach ${o.mine}.`
              : `As big as a Hiking ${o.needs} day.`}
        </span>
      </p>
      {o.expectedSec !== null && (
        <p className="text-zinc-600 dark:text-zinc-400">
          About {about(o.expectedSec)} at your usual pace.
        </p>
      )}
      {o.mine === null && (
        <Link href="/levels" className="self-start underline underline-offset-2">
          {o.kind === "hike" ? "Find your level" : "Log a run to compare"}
        </Link>
      )}
      {technical && (
        <p className="text-zinc-600 dark:text-zinc-400">
          That&rsquo;s fitness only. Terrain here is rated {SKILL_LABEL[a.skillLevel].toLowerCase()}
          {a.skillNotes ? "; see the skills needed below" : ""}.
        </p>
      )}
    </section>
  );
}
