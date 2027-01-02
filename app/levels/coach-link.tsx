import { PendingLink } from "@/app/_components/pending-link";

/** Opens the coaches for this level, with a way back to it. */
export function CoachLink({ levelKey }: { levelKey: string }) {
  return (
    <PendingLink
      href={`/friends/coaches/find?level=${levelKey}`}
      className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-zinc-300 bg-white px-3.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
    >
      Find a coach
    </PendingLink>
  );
}

/** The top of every page under Levels: its name, a coach for it, and a line about it. */
export function LevelTitle({
  levelKey,
  emoji,
  name,
  children,
}: {
  levelKey: string;
  emoji?: string;
  name: string;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 break-words text-3xl font-semibold tracking-tight">
          {emoji && <span aria-hidden>{emoji} </span>}
          {name}
        </h1>
        <CoachLink levelKey={levelKey} />
      </div>
      {children && <p className="mt-1 text-sm text-zinc-500">{children}</p>}
    </div>
  );
}
