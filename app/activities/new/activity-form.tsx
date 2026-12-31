"use client";

// The Add Activity page's form: the shared fields, plus "Save for later".

import { useActionState, useRef, useState, useTransition } from "react";

import {
  createActivity,
  createDraftActivity,
  type ActivityFormState,
} from "@/app/actions/activities";
import { ActivityFormFields } from "@/app/_components/activity-form-fields";
import { useFormParts } from "@/app/_components/form-parts-context";
import { blankActivity } from "@/app/_components/new-activity-modal";
import type { TagMap } from "@/lib/domain/tags";

export function ActivityForm({ tagMap, todayStr }: { tagMap: TagMap; todayStr: string }) {
  const [state, formAction, isPending] = useActionState<ActivityFormState, FormData>(
    createActivity,
    null
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [more, setMore] = useState(false);
  const always = useFormParts().length > 0;
  const [draftPending, startDraft] = useTransition();
  const [draftError, setDraftError] = useState<string | null>(null);

  // Parks it in Total View → Archived, on no calendar. Only a name is needed.
  function saveForLater() {
    const form = formRef.current;
    if (!form) return;
    const name = form.querySelector<HTMLInputElement>('input[name="name"]');
    if (name && !name.value.trim()) {
      name.reportValidity();
      return;
    }
    const ok = window.confirm(
      "Save this as a draft for later?\n\n" +
        "It will be parked in Total View → Archived (not on any calendar) " +
        "so you can finish it when you're ready. To activate it later, open " +
        "Total View, find it under Archived, and choose Unarchive."
    );
    if (!ok) return;
    setDraftError(null);
    const fd = new FormData(form);
    startDraft(async () => {
      // Redirects to Total View when it works.
      const res = await createDraftActivity(null, fd);
      if (res && "error" in res) setDraftError(res.error);
    });
  }

  const error = draftError ?? (state && "error" in state ? state.error : null);

  return (
    <form
      ref={formRef}
      action={formAction}
      data-density="compact"
      onKeyDown={(e) => {
        // Enter in a field shouldn't send a half-filled form.
        const { tagName } = e.target as HTMLElement;
        if (e.key === "Enter" && tagName !== "TEXTAREA" && tagName !== "BUTTON") e.preventDefault();
      }}
      className="flex w-full min-w-0 max-w-full flex-1 flex-col gap-2"
    >
      <ActivityFormFields
        initialValues={blankActivity(todayStr)}
        tagMap={tagMap}
        todayStr={todayStr}
        onMore={setMore}
        showSelection
        showEntry
      />

      {error && (
        <p
          role="alert"
          className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}

      {/* Stays at the bottom of the screen while the form scrolls; -mx-6 cancels the page's
          own padding so it meets both edges. */}
      <div
        className="sticky bottom-0 z-20 -mx-6 mt-auto flex flex-wrap justify-end gap-2 border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        {(more || always) && (
          <button
            type="button"
            onClick={saveForLater}
            disabled={isPending || draftPending}
            className="min-h-11! rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            {draftPending ? "Saving…" : "Save for later"}
          </button>
        )}
        <button
          type="submit"
          disabled={isPending || draftPending}
          className="min-h-11! rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {isPending ? "Adding…" : "Add Activity"}
        </button>
      </div>
    </form>
  );
}
