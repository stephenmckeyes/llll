// ---------------------------------------------------------------------------
// /reviews — every review you've turned on: the one in progress and the
// finished ones, newest first.
// ---------------------------------------------------------------------------

import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";
import { getReviewSetup } from "@/app/actions/reviews";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";
import { CADENCE_LABEL, listPeriods, periodLabel } from "@/lib/domain/reviews";

export default async function ReviewsPage() {
  await requireOnboardedUser();
  const { today, cadences, first } = await getReviewSetup();

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 pb-28 dark:bg-zinc-950">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Reviews</h1>
          <PendingLink
            href="/settings/reviews"
            className="inline-flex min-h-9 items-center text-sm text-zinc-500 underline underline-offset-2"
          >
            Choose which you get
          </PendingLink>
        </div>
        <NotificationBell />
      </header>

      {cadences.length === 0 || !first || first > today ? (
        <p className="rounded-md border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {cadences.length === 0
            ? "All reviews are turned off."
            : "Your first review appears once you have something on your schedule."}
        </p>
      ) : (
        cadences.map((c) => (
          <section key={c} className="flex flex-col gap-2">
            <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500">
              {CADENCE_LABEL[c]}
            </h2>
            <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {listPeriods(c, today, first, c === "week" ? 9 : 7).map((p) => (
                <li key={p.start}>
                  <PendingLink
                    href={`/reviews/${p.cadence}/${p.start}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  >
                    <span className="font-medium">{periodLabel(p)}</span>
                    <span className="text-zinc-500">{p.end >= today ? "So far" : "→"}</span>
                  </PendingLink>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
