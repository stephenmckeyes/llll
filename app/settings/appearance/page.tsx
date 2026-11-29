// ---------------------------------------------------------------------------
// /settings/appearance — theme picker (System / Light / Dark / Sleep).
//
// Sleep mode = dark base + a warm, low-blue filter via globals.css.
// All persistence is client-side (localStorage) per the ThemeToggle
// implementation — no profile column needed.
// ---------------------------------------------------------------------------

import { SettingsShell } from "../_settings-shell";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import {
  isStreaksRange,
  type StreaksRange,
} from "@/lib/domain/streaks-range";
import { isTimeFormat, type TimeFormat } from "@/lib/ui/format-time";
import { CalendarSync } from "./calendar-sync";
import { DefaultCalendarFilterPicker } from "./default-calendar-filter-picker";
import { DefaultStreaksRangePicker } from "./default-streaks-range-picker";
import { DefaultUntimedOpenPicker } from "./default-untimed-open-picker";
import { TimeFormatPicker } from "./time-format-picker";
import { ConfirmFuturePicker } from "./confirm-future-picker";
import { TitleDisplayPicker } from "./title-display-picker";
import { ReplayIntros } from "./replay-intros";
import { ThemeToggle } from "../theme-toggle";

export default async function AppearanceSettingsPage() {
  const { supabase, user } = await requireOnboardedUser();

  const [{ data: profile }, { data: tagRows }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "time_format, ics_token, default_streaks_range, default_calendar_hidden_tags, default_untimed_open"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("tags")
      .select("name")
      .is("archived_at", null)
      .order("name", { ascending: true }),
  ]);
  const rawFormat =
    (profile as { time_format?: string } | null)?.time_format ?? "auto";
  const initialFormat: TimeFormat = isTimeFormat(rawFormat)
    ? rawFormat
    : "auto";
  const initialIcsToken =
    (profile as { ics_token?: string | null } | null)?.ics_token ?? null;
  const rawRange =
    (profile as { default_streaks_range?: string } | null)?.default_streaks_range ??
    "total";
  const initialStreaksRange: StreaksRange = isStreaksRange(rawRange)
    ? rawRange
    : "total";
  const initialHiddenTags: string[] = Array.isArray(
    (profile as { default_calendar_hidden_tags?: string[] } | null)
      ?.default_calendar_hidden_tags
  )
    ? ((profile as { default_calendar_hidden_tags: string[] })
        .default_calendar_hidden_tags)
    : [];
  const allTags: string[] = ((tagRows ?? []) as Array<{ name: string }>).map(
    (r) => r.name
  );
  const initialUntimedOpen: boolean = Boolean(
    (profile as { default_untimed_open?: boolean } | null)
      ?.default_untimed_open ?? false
  );

  return (
    <SettingsShell title="Appearance">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Theme controls how Mission looks. Sleep mode dims the screen and
        shifts colors warm to minimize blue light before bed.
      </p>
      <ThemeToggle />

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        <strong>Battery:</strong> on phones with OLED screens (most recent
        iPhones and Android flagships) dark and sleep modes draw less
        power — roughly 5–15% less at typical brightness, and up to ~40%
        at high brightness, since black pixels are switched off. On LCD
        screens it makes no meaningful difference.
      </p>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Time format</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Controls how scheduled times render everywhere — day list,
          activity modal, week/month banners.
        </p>
        <TimeFormatPicker initialFormat={initialFormat} />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Streaks default range</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Which range tab opens when you tap Streaks with no explicit
          range in the URL.
        </p>
        <DefaultStreaksRangePicker initialRange={initialStreaksRange} />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Calendar default filter</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Tags picked here are hidden from Calendar (Day / Week / Month /
          Year / Timeline) on cold-open. You can still change the filter
          in the moment via the &ldquo;Filters&rdquo; button on the
          Calendar — cold-open resets to this default.
        </p>
        <DefaultCalendarFilterPicker
          allTags={allTags}
          initialHidden={initialHiddenTags}
        />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Timeline untimed dropdown</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Whether each day&rsquo;s &ldquo;Untimed activities&rdquo; block
          in the Timeline view starts collapsed or expanded. Collapsed
          hides the row list under a tap-to-expand summary; Expanded
          shows it inline.
        </p>
        <DefaultUntimedOpenPicker initialOpen={initialUntimedOpen} />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Calendar sync</h2>
        <CalendarSync initialToken={initialIcsToken} />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Activity titles</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          How long activity names show on the calendar (Day list and
          Week/Month banners): wrapped onto more lines (default), cut off with
          &ldquo;…&rdquo;, or in smaller text so more of the name fits.
        </p>
        <TitleDisplayPicker />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Completion prompts</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          By default Mission asks before you mark an occurrence that&rsquo;s
          scheduled in the future. Turn this off to skip the confirmation.
        </p>
        <ConfirmFuturePicker />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Intro tips</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Replay the first-time intro popups (e.g. Coaches) that appear when you
          open a page for the first time.
        </p>
        <ReplayIntros />
      </div>

      {/* Add Activity density picker removed per user spec — the form
          now always renders in the (previously-optional) Compact
          style. The DB column `profiles.add_activity_density` is
          left in place in case we want to re-introduce the picker
          later; every reader falls back to "compact" unconditionally
          now. */}
    </SettingsShell>
  );
}
