// ---------------------------------------------------------------------------
// /onboarding — first-time-user setup screen.
//
// Sends anyone signed out to log in and anyone already set up home, then shows the form.
// ---------------------------------------------------------------------------

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // If the user is already onboarded, bounce straight home — we don't
  // want to let them re-enter the form and accidentally overwrite their
  // timezone. (Future: when /settings grows a TZ control, this stops
  // being a concern.)
  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded_at")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.onboarded_at) redirect("/");

  const agent = (await headers()).get("user-agent") ?? "";
  const install = /iPhone|iPad/.test(agent)
    ? "In Safari, tap Share, then Add to Home Screen."
    : /Android/.test(agent)
      ? "In Chrome, tap the ⋮ menu, then Add to Home screen."
      : null;

  return (
    <main className="trail-top mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-6 p-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">
          Welcome to Mission
        </h1>
      </header>

      <OnboardingForm />

      {/* Only the steps for the phone they're on, and nothing on a computer. */}
      {install && (
        <p className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">Make it an app on your phone.</span> {install}
        </p>
      )}
    </main>
  );
}
