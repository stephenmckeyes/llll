"use client";

// Pick where it's from, see what's coming up, untick what you don't want, add.
// A file is read right here in the browser; only a link goes to the server.

import { useMemo, useRef, useState, useTransition } from "react";

import { PendingLink } from "@/app/_components/pending-link";
import { type CalendarRead, type ImportEvent, isCalendar, MAX_FILE, readCalendar } from "@/lib/domain/ics-import";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { formatTimeRange } from "@/lib/ui/format-time";

const SOURCES = [
  {
    id: "google",
    label: "Google",
    steps: [
      "On a computer, open Google Calendar, then Settings.",
      "On the left, choose your calendar, then Integrate calendar.",
      "Copy “Secret address in iCal format” and paste it here.",
    ],
  },
  {
    id: "outlook",
    label: "Outlook",
    steps: [
      "On a computer, open Outlook’s calendar, then Settings, Calendar, Shared calendars.",
      "Under Publish a calendar, choose yours with all details, then Publish.",
      "Copy the ICS link and paste it here. You can unpublish it once you’re done.",
    ],
  },
  {
    id: "apple",
    label: "Apple",
    steps: [
      "In the iPhone Calendar app, tap Calendars, then ⓘ next to yours.",
      "Turn on Public Calendar, tap Share Link and copy it.",
      "Paste it here. You can turn Public Calendar off once you’re done.",
    ],
  },
  { id: "file", label: "A file", steps: ["Most calendars can export an .ics file. Choose it here."] },
] as const;

const button =
  "rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";

const shortDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

function whenText(e: ImportEvent): string {
  const time = e.time ? formatTimeRange(e.time, e.endTime) : "";
  const days =
    e.rhythm.type !== "single"
      ? e.rhythm.type === "interval" && e.rhythm.days % 7 === 0
        ? `Every ${e.rhythm.days / 7} weeks`
        : summarizeRhythm(e.rhythm)
      : e.end && e.end > e.start
        ? `${shortDate(e.start)} to ${shortDate(e.end)}`
        : shortDate(e.start);
  return [days, time].filter(Boolean).join(", ");
}

export function ImportCalendar({
  timeZone,
  today,
  known,
  readLink,
  save,
}: {
  timeZone: string;
  today: string;
  known: string[];
  readLink: (link: string) => Promise<CalendarRead | { error: string }>;
  save: (events: ImportEvent[]) => Promise<{ added: number } | { error: string }>;
}) {
  const [source, setSource] = useState<(typeof SOURCES)[number]["id"]>("google");
  const [link, setLink] = useState("");
  const [found, setFound] = useState<CalendarRead | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<number | null>(null);
  const [here, setHere] = useState(known);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);

  const groups = useMemo(
    () =>
      [
        { title: "Repeats", events: found?.events.filter((e) => e.rhythm.type !== "single") ?? [] },
        { title: "Once", events: found?.events.filter((e) => e.rhythm.type === "single") ?? [] },
      ].filter((g) => g.events.length > 0),
    [found]
  );
  const chosen = found?.events.filter((e) => !off.has(e.uid)) ?? [];

  function show(read: CalendarRead | { error: string }) {
    if ("error" in read) return setError(read.error);
    setOff(new Set());
    setFound(read);
  }
  function openLink() {
    setError(null);
    start(async () => show(await readLink(link)));
  }
  function openFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    start(async () => {
      if (f.size > MAX_FILE) return setError("That file is too big.");
      const text = await f.text();
      if (!isCalendar(text)) {
        return setError(
          /\.zip$/i.test(f.name)
            ? "That's a zip file. Open it first, then choose the .ics file inside."
            : "That's not a calendar file. It should end in .ics."
        );
      }
      show(readCalendar(text, { timeZone, today, known: here }));
    });
  }
  function add() {
    setError(null);
    start(async () => {
      const res = await save(chosen);
      if ("error" in res) return setError(res.error);
      setHere([...here, ...chosen.map((e) => e.uid)]);
      setAdded(res.added);
      setFound(null);
      setLink("");
    });
  }
  const toggle = (uid: string) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });

  const problem = error && (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {error}
    </p>
  );

  if (added !== null) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-lg font-medium" role="status">
          {added === 1 ? "1 activity is" : `${added} activities are`} on your calendar.
        </p>
        <PendingLink href="/" className={button}>
          See your calendar
        </PendingLink>
        <button type="button" onClick={() => setAdded(null)} className="tap text-sm underline underline-offset-2">
          Bring in another one
        </button>
      </div>
    );
  }

  if (found) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400" role="status">
            {found.events.length === 0
              ? found.already > 0
                ? "Everything coming up in it is already in Mission."
                : "Nothing is coming up in that calendar."
              : `${found.events.length} coming up${found.already > 0 ? `, and ${found.already} already in Mission` : ""}.`}
          </p>
          {found.events.length > 1 && (
            <button
              type="button"
              onClick={() => setOff(chosen.length > 0 ? new Set(found.events.map((e) => e.uid)) : new Set())}
              className="tap shrink-0 text-sm underline underline-offset-2"
            >
              {chosen.length > 0 ? "Untick all" : "Tick all"}
            </button>
          )}
        </div>
        {groups.map((g) => (
          <section key={g.title} className="flex flex-col gap-1">
            <h2 className="text-base font-semibold">{g.title}</h2>
            <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {g.events.map((e) => (
                <li key={e.uid}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={!off.has(e.uid)}
                      onChange={() => toggle(e.uid)}
                      className="size-5 shrink-0 accent-zinc-900 dark:accent-zinc-50"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{e.name}</span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">{whenText(e)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {found.more > 0 && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {found.more} more didn&rsquo;t fit. Add these, then bring it in again for the rest.
          </p>
        )}
        {problem}
        <div className="sticky bottom-0 -mx-6 flex items-center justify-between gap-3 border-t border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950">
          <button type="button" onClick={() => setFound(null)} disabled={pending} className="tap text-sm underline underline-offset-2">
            Back
          </button>
          {found.events.length > 0 && (
            <button type="button" onClick={add} disabled={pending || chosen.length === 0} className={button}>
              {pending ? "Adding…" : `Add ${chosen.length}`}
            </button>
          )}
        </div>
      </div>
    );
  }

  const current = SOURCES.find((s) => s.id === source)!;
  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label="Where it's from" className="grid grid-cols-4 gap-1 rounded-md border border-zinc-200 p-1 dark:border-zinc-800">
        {SOURCES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === source}
            onClick={() => {
              setSource(s.id);
              setError(null);
            }}
            className={`min-h-10 rounded px-1 text-sm font-medium ${
              s.id === source
                ? "bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <ol className={`flex flex-col gap-2 text-sm ${current.steps.length > 1 ? "list-decimal pl-5" : "list-none"}`}>
        {current.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>

      {source === "file" ? (
        <>
          <input
            ref={file}
            type="file"
            accept=".ics,text/calendar"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              openFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => file.current?.click()} disabled={pending} className={`${button} self-start`}>
            {pending ? "Reading…" : "Choose a file"}
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            openLink();
          }}
          className="flex flex-col gap-3"
        >
          <input
            type="text"
            inputMode="url"
            aria-label="Calendar link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder={source === "apple" ? "webcal://…" : "https://…"}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-base focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50"
          />
          <button type="submit" disabled={pending || !link.trim()} className={`${button} self-start`}>
            {pending ? "Reading…" : "See what’s coming up"}
          </button>
        </form>
      )}
      {problem}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        This copies what&rsquo;s coming up, once. Mission doesn&rsquo;t keep the link, and later changes in your other
        calendar won&rsquo;t show here until you bring it in again.
      </p>
      <PendingLink href="/" className="tap self-start text-sm underline underline-offset-2">
        Go to your calendar
      </PendingLink>
    </div>
  );
}
