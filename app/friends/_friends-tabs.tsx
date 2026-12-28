// ---------------------------------------------------------------------------
// FriendsTabs — the top-level tab switcher shared by /friends and its
// sibling routes (groups, coaches, invitations).
//
// Same visual pattern as SectionTabs (which fronts Calendar / Streaks /
// Total on the Schedule surface). The "Friends" tab is the existing
// per-person view; Groups has a dropdown to pick which of yours to see.
//
// Kept in its own file so all the pages render the tab strip
// identically without dragging component state into the page bodies.
// ---------------------------------------------------------------------------

import Link from "next/link";

import { TabPending } from "@/app/_components/tab-pending";

export type FriendsTabKind =
  | "friends"
  | "groups"
  | "coaches"
  | "invitations";

export function FriendsTabs({
  active,
  bottomAnchored = false,
}: {
  active: FriendsTabKind;
  /** When true, render the strip inverted left→right (flex-row-reverse)
   *  so the visual order is […, Groups, Friends] — matching
   *  the bottom-anchored Schedule tabs. DOM order stays Friends-first. */
  bottomAnchored?: boolean;
}) {
  return (
    <nav
      aria-label="Community section"
      className={`flex gap-0.5 rounded-md border border-zinc-200 p-0.5 dark:border-zinc-800 ${
        bottomAnchored ? "flex-row-reverse" : ""
      }`}
    >
      <FriendsTab label="Friends" href="/friends" active={active === "friends"} />
      <FriendsTab label="Groups" href="/friends/groups" active={active === "groups"} />
      <FriendsTab label="Coaches" href="/friends/coaches" active={active === "coaches"} />
      <FriendsTab
        label="Invitations"
        href="/friends/invitations"
        active={active === "invitations"}
      />
    </nav>
  );
}

function FriendsTab({
  label,
  href,
  active,
}: {
  label: string;
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex flex-auto items-center justify-center whitespace-nowrap rounded px-1 py-2 text-center text-[13px] font-semibold transition-colors sm:flex-1 sm:px-3 sm:py-1 sm:text-sm ${
        active
          ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
          : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
      }`}
    >
      {label}
      <TabPending />
    </Link>
  );
}
