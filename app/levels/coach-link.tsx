import { PendingLink } from "@/app/_components/pending-link";

/** Opens the coaches for this level, with a way back to it. */
export function CoachLink({ levelKey }: { levelKey: string }) {
  return (
    <PendingLink
      href={`/friends/coaches/find?level=${levelKey}`}
      className="inline-flex min-h-11 items-center self-start rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
    >
      Find a coach
    </PendingLink>
  );
}
