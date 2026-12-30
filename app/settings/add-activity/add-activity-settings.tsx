"use client";

// The switches for what Add Activity always shows, under a small live copy of the form.

import { useState } from "react";

import { updateAddActivityFields } from "@/app/actions/appearance";
import { ActivityFormFields } from "@/app/_components/activity-form-fields";
import { FormPartsProvider } from "@/app/_components/form-parts-context";
import { blankActivity } from "@/app/_components/new-activity-modal";
import { FORM_PART_LABEL, parseFormParts, SHOWN_PARTS, type FormPart } from "@/lib/domain/form-parts";

import { SwitchList } from "../switch-list";

export function AddActivitySettings({ initial, todayStr }: { initial: FormPart[]; todayStr: string }) {
  const [on, setOn] = useState<FormPart[]>(initial);
  return (
    <>
      {/* Stays in view while the switches scroll under it. */}
      <div className="sticky top-0 z-10 -mx-6 bg-white px-6 pb-3 pt-1 dark:bg-zinc-950">
        <div
          inert
          aria-hidden
          className="max-h-[42svh] overflow-hidden rounded-xl border-4 border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <form data-density="compact" style={{ zoom: 0.7 }}>
            <FormPartsProvider parts={on}>
              <ActivityFormFields
                initialValues={blankActivity(todayStr)}
                tagMap={{}}
                todayStr={todayStr}
                showSelection
                showEntry
              />
            </FormPartsProvider>
          </form>
        </div>
      </div>
      <SwitchList
        rows={SHOWN_PARTS.map((id) => ({ id, ...FORM_PART_LABEL[id] }))}
        initialOn={initial}
        save={updateAddActivityFields}
        onChange={(ids) => setOn(parseFormParts(ids))}
        allLabel="Turn all on"
      />
    </>
  );
}
