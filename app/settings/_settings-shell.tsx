// ---------------------------------------------------------------------------
// SettingsShell — shared chrome for every sub-page under /settings/*.
//
// Provides:
//   - A consistent <main> container so width / padding match the index.
//   - A back button to Settings, so users can always return to the index
//     without using the browser back button.
//   - The section title rendered as the page <h1>.
//
// Pages embed their interactive content inside <SettingsShell>. iPhone-
// Settings-style: each sub-page has the same frame and a leading-back
// arrow.
// ---------------------------------------------------------------------------

import { BackButton } from "@/app/_components/back-button";

export function SettingsShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="trail-top [--trail:-8rem] mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-6 bg-white p-6 dark:bg-zinc-950">
      <header className="flex items-center gap-3">
        <BackButton href="/settings" label="Settings" />
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </header>
      {children}
    </main>
  );
}
