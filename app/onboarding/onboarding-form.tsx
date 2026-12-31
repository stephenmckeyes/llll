"use client";

// First-time setup: a name and a username. The time zone comes from the phone or
// computer and isn't asked about; it can be changed in Settings.

import { useActionState, useState, useSyncExternalStore } from "react";

import { completeOnboarding, type OnboardingState } from "@/app/actions/onboarding";

const zone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};
const never = () => () => {};
const field =
  "min-h-12 rounded-lg border border-zinc-300 bg-white px-3 text-base focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";

export function OnboardingForm() {
  const timezone = useSyncExternalStore(never, zone, () => "UTC");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [state, formAction, isPending] = useActionState<OnboardingState, FormData>(completeOnboarding, null);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="timezone" value={timezone} />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">What should we call you?</span>
        <input
          type="text"
          name="displayName"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={80}
          autoComplete="given-name"
          placeholder="Optional"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Pick a username</span>
        <input
          type="text"
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          minLength={3}
          maxLength={30}
          pattern="[a-zA-Z0-9_.]{3,30}"
          title="3 to 30 letters, numbers, dots or underscores"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="e.g. alex_92"
          className={field}
        />
        <span className="text-sm text-zinc-500">Friends find you with it.</span>
      </label>

      {state && "error" in state && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {state.error}
        </p>
      )}

      {/* Start comes first in the code, so Enter in a field picks it. */}
      <div className="flex flex-col gap-2 pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-12 rounded-lg bg-zinc-900 px-6 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {isPending ? "Starting…" : "Start"}
        </button>
        <button
          type="submit"
          name="next"
          value="import"
          disabled={isPending}
          className="min-h-12 rounded-lg border border-zinc-300 px-6 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Start with my Google, Outlook or Apple calendar
        </button>
      </div>
    </form>
  );
}
