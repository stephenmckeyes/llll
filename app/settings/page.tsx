// ---------------------------------------------------------------------------
// /settings — the Settings index.
//
// iPhone-Settings-style: a list of link tiles, each leading to its own
// focused sub-page. The actual configurable bits (theme, export, TZ,
// account) all live under /settings/<name>. This page is just the
// chooser.
//
// Sign-out lives at the very bottom (per user spec — not the first
// thing the user sees).
// ---------------------------------------------------------------------------

import { TAGS_ON } from "@/lib/domain/tags";
import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";

import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import { SignOutButton } from "./sign-out-button";
import { TileIcon } from "./tile-icon";

type TileItem = {
  href: string;
  label: string;
  hint: string;
};

const TILES: TileItem[] = [
  {
    href: "/settings/account",
    label: "Account",
    hint: "Email, password, display name.",
  },
  {
    href: "/settings/timezone",
    label: "Time zone",
    hint: "When your day starts and ends.",
  },
  {
    href: "/settings/appearance",
    label: "Appearance",
    hint: "Light, dark or sleep mode, and how things look.",
  },
  {
    href: "/settings/add-activity",
    label: "Add Activity",
    hint: "How much the form shows before \"+ More options\".",
  },
  {
    href: "/settings/calendar",
    label: "Calendar",
    hint: "Planning your day, filters, and other calendars.",
  },
  {
    href: "/settings/city",
    label: "City",
    hint: "Where distances are measured from.",
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    hint: "Reminders and which notices you get.",
  },
  {
    href: "/settings/reviews",
    label: "Reviews",
    hint: "Weekly, monthly, quarterly, half-year or yearly.",
  },
  {
    href: "/settings/tags",
    label: "Tags",
    hint: "Rename or delete tags.",
  },
  {
    href: "/settings/streaks",
    label: "Streaks",
    hint: "How streaks and statistics are shown.",
  },
  {
    href: "/settings/data",
    label: "Data",
    hint: "Download a copy of your activities.",
  },
  {
    href: "/settings/feedback",
    label: "Feedback",
    hint: "Report a bug or suggest an improvement.",
  },
];

export default async function SettingsPage() {
  // Auth + onboarded gate. We don't need the user/profile here (each
  // sub-page fetches what it needs), but bouncing unauthed visitors is
  // still required.
  await requireOnboardedUser();

  return (
    <main className="trail-top [--trail:-8rem] mx-auto flex h-full w-full max-w-2xl flex-col bg-white px-6 pt-6 dark:bg-zinc-950">
      <header className="mb-4 flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">
            Settings
          </h1>
        </div>
        <NotificationBell />
      </header>

      {/* Tiles scroll only when they don't fit — the header and Sign out
          stay pinned, so Sign out is always visible. A scrollbar appears
          here automatically once there are too many tiles to fit. */}
      <ul className="min-h-0 divide-y divide-zinc-200 overflow-y-auto rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
        {TILES.filter((t) => TAGS_ON || t.href !== "/settings/tags").map((t) => (
          <li key={t.href}>
            <PendingLink
              href={t.href}
              className="flex items-center gap-3.5 px-4 py-2.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900"
            >
              <TileIcon name={t.href.split("/")[2]} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base font-medium">{t.label}</span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t.hint}
                </span>
              </span>
              <span
                aria-hidden
                className="text-lg leading-none text-zinc-400 dark:text-zinc-600"
              >
                ›
              </span>
            </PendingLink>
          </li>
        ))}
      </ul>

      {/* Pinned at the bottom, never scrolled off. */}
      <div className="shrink-0 py-4">
        <SignOutButton />
      </div>
    </main>
  );
}
