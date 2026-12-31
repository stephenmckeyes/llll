// What the planner's screens share.

export const primary =
  "min-h-12 rounded-lg bg-zinc-900 px-6 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
/** The other thing you could do, under the primary button. */
export const quiet =
  "min-h-12 rounded-lg border border-zinc-300 bg-white px-4 text-center text-base font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900";
export const field =
  "min-h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";
export const choice = (on: boolean) =>
  `min-h-11 rounded-lg border px-4 py-2 text-left text-sm font-medium ${
    on
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
      : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
  }`;
