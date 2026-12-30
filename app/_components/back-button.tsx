import { PendingLink } from "./pending-link";

const classes =
  "inline-flex min-h-11 w-fit shrink-0 touch-manipulation items-center gap-1.5 rounded-md border border-zinc-300 pl-2 pr-3 text-sm font-semibold hover:bg-zinc-100 active:bg-zinc-200 dark:border-zinc-700 dark:hover:bg-zinc-900 dark:active:bg-zinc-800";

/** The way back at the top of a page: big enough to hit, darkens when pressed, and spins
 *  until the next page is there. Give it `onClick` instead of `href` to close something. */
export function BackButton({
  href,
  label,
  onClick,
}: { label: string } & ({ href: string; onClick?: never } | { href?: never; onClick: () => void })) {
  const inside = (
    <>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="h-5 w-5"
      >
        <path d="M15 6l-6 6 6 6" />
      </svg>
      {label}
    </>
  );
  return href === undefined ? (
    <button type="button" onClick={onClick} className={classes}>
      {inside}
    </button>
  ) : (
    <PendingLink href={href} className={classes}>
      {inside}
    </PendingLink>
  );
}
