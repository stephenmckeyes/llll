"use server";

// Bringing in another calendar (migration 0126: activities.import_uid). A link is
// opened once and never stored; a file is read in the browser and never sent here.

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { invalidateBackfillCache } from "@/lib/domain/backfill";
import { calendarLink } from "@/lib/domain/calendar-link";
import { type CalendarRead, isCalendar, MAX_EVENTS, MAX_FILE, readCalendar } from "@/lib/domain/ics-import";
import { importRows } from "@/lib/domain/import-rows";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { readImportedIds } from "@/lib/supabase/imported-ids";
import { createClient } from "@/lib/supabase/server";
import { rhythmSchema } from "@/lib/validators/rhythm";

/** The file behind a link, following only redirects to the same few places. */
async function open(link: string): Promise<{ text: string } | { error: string }> {
  const failed = { error: "That link didn't open. Check that you copied all of it." };
  const stop = AbortSignal.timeout(15_000);
  let next = link;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const checked = calendarLink(next);
      if ("error" in checked) return hop === 0 ? checked : failed;
      const res = await fetch(checked.url, { redirect: "manual", signal: stop, cache: "no-store" });
      const to = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && to) {
        await res.body?.cancel();
        next = new URL(to, checked.url).href;
        continue;
      }
      if (!res.ok || !res.body) return failed;
      const decoder = new TextDecoder();
      let text = "";
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        if (text.length > MAX_FILE) {
          await reader.cancel();
          return { error: "That calendar is too big to bring in by link." };
        }
      }
      return isCalendar(text) ? { text } : failed;
    }
  } catch {
    // Timed out or unreachable. The link is a secret, so it's not logged.
  }
  return failed;
}

export async function readCalendarLink(link: string): Promise<CalendarRead | { error: string }> {
  const parsed = z.string().max(2000).safeParse(link);
  if (!parsed.success) return { error: "That doesn't look like a link." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [file, { data: profile }, known] = await Promise.all([
    open(parsed.data),
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    readImportedIds(),
  ]);
  if ("error" in file) return file;
  const timeZone = (profile?.timezone as string | null) ?? "UTC";
  return readCalendar(file.text, { timeZone, today: todayInTimeZone(timeZone), known });
}

const day = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const eventsSchema = z
  .array(
    z.object({
      uid: z.string().min(1).max(450),
      name: z.string().min(1).max(120),
      notes: z.string().max(500).nullable(),
      rhythm: rhythmSchema,
      start: day,
      end: day.nullable(),
      time: time.nullable(),
      endTime: time.nullable(),
      skip: z.array(day).max(400),
    })
  )
  .min(1)
  .max(MAX_EVENTS);

export async function importEvents(input: z.input<typeof eventsSchema>): Promise<{ added: number } | { error: string }> {
  const parsed = eventsSchema.safeParse(input);
  if (!parsed.success) return { error: "Something in that calendar couldn't be read." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const known = new Set(await readImportedIds());
  const fresh = [...new Map(parsed.data.map((e) => [e.uid, e])).values()].filter((e) => !known.has(e.uid));
  if (fresh.length === 0) return { added: 0 };

  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  const { activities, instances } = importRows(fresh, user.id, randomUUID, todayInTimeZone(profile?.timezone ?? "UTC"));
  const { error } = await supabase.from("activities").insert(activities);
  if (error) return { error: "Couldn't save those. Nothing was added." };
  for (let i = 0; i < instances.length; i += 500) {
    const { error: dayError } = await supabase.from("activity_instances").insert(instances.slice(i, i + 500));
    if (dayError) {
      // Take back what this import just added, so trying again starts clean.
      await supabase.from("activities").delete().in("id", activities.map((a) => a.id));
      return { error: "Couldn't save those. Nothing was added." };
    }
  }
  invalidateBackfillCache(user.id);
  revalidatePath("/");
  return { added: fresh.length };
}
