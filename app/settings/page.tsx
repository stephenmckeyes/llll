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

import { NotificationBell } from "@/app/_components/notification-bell";
import { PendingLink } from "@/app/_components/pending-link";

import { signOut } from "@/app/actions/auth";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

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
    label: "Timezone",
    hint: "Anchor your day at the right TZ.",
  },
  {
    href: "/settings/appearance",
    label: "Appearance",
    hint: "Light, dark, sleep mode.",
  },
  {
    href: "/settings/location",
    label: "Location",
    hint: "Remember the location you last shared.",
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    hint: "Choose which notices you get.",
  },
  {
    href: "/settings/tags",
    label: "Tags",
    hint: "Rename or delete tags across every activity that uses them.",
  },
  {
    href: "/settings/streaks",
    label: "Streaks",
    hint: "How streaks + statistics are shown.",
  },
  {
    href: "/settings/data",
    label: "Data",
    hint: "Export your activities as JSON.",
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
    <main className="mx-auto flex h-full w-full max-w-2xl flex-col bg-white px-6 pt-6 dark:bg-zinc-950">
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
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
        {TILES.map((t) => (
          <li key={t.href}>
            <PendingLink
              href={t.href}
              className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-white px-4 py-2.5 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
            >
              <span className="flex flex-col">
                <span className="text-sm font-medium">{t.label}</span>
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

      {/* Sign-out pinned at the very bottom (shrink-0) — always visible,
          never scrolled off. */}
      <section className="mt-4 flex shrink-0 flex-col gap-2 border-t border-zinc-200 pt-4 pb-3 dark:border-zinc-800">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Session
        </h2>
        <form action={signOut}>
          <button
            type="submit"
            className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-zinc-950 dark:text-red-400 dark:hover:bg-red-950"
          >
            Sign out
          </button>
        </form>
      </section>
    </main>
  );
}
