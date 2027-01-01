// /settings/appearance — theme, time format and other display choices.

import { SettingsShell } from "../_settings-shell";
import { requireOnboardedUser } from "@/lib/auth/require-onboarded-user";

import {
  isStreaksRange,
  type StreaksRange,
} from "@/lib/domain/streaks-range";
import { isTimeFormat, type TimeFormat } from "@/lib/ui/format-time";
import { DefaultStreaksRangePicker } from "./default-streaks-range-picker";
import { TimeFormatPicker } from "./time-format-picker";
import { ConfirmFuturePicker } from "./confirm-future-picker";
import { TitleDisplayPicker } from "./title-display-picker";
import { ReplayIntros } from "./replay-intros";
import { ThemePicker } from "./theme-picker";
import { ThemeToggle } from "../theme-toggle";

export default async function AppearanceSettingsPage() {
  const { supabase, user } = await requireOnboardedUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("time_format, default_streaks_range")
    .eq("id", user.id)
    .maybeSingle();
  const rawFormat =
    (profile as { time_format?: string } | null)?.time_format ?? "auto";
  const initialFormat: TimeFormat = isTimeFormat(rawFormat)
    ? rawFormat
    : "auto";
  const rawRange =
    (profile as { default_streaks_range?: string } | null)?.default_streaks_range ??
    "total";
  const initialStreaksRange: StreaksRange = isStreaksRange(rawRange)
    ? rawRange
    : "total";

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
        <h2 className="text-base font-semibold">Celebrations</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          What happens when you complete an activity. Finishing everything for
          the day gets a bigger one.
        </p>
        <ThemePicker />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Time format</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Controls how scheduled times render everywhere — day list,
          activity modal, week/month banners.
        </p>
        <TimeFormatPicker initialFormat={initialFormat} />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Streaks default range</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Which range tab opens when you tap Streaks with no explicit
          range in the URL.
        </p>
        <DefaultStreaksRangePicker initialRange={initialStreaksRange} />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Activity titles</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          How long activity names show on the calendar (Day list and
          Week/Month banners): wrapped onto more lines (default), cut off with
          &ldquo;…&rdquo;, or in smaller text so more of the name fits.
        </p>
        <TitleDisplayPicker />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Completion prompts</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          By default Mission asks before you mark an occurrence that&rsquo;s
          scheduled in the future. Turn this off to skip the confirmation.
        </p>
        <ConfirmFuturePicker />
      </div>

      <hr className="my-2 border-zinc-200 dark:border-zinc-800" />

      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Intro tips</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Replay the first-time intro popups (e.g. Coaches) that appear when you
          open a page for the first time.
        </p>
        <ReplayIntros />
      </div>

    </SettingsShell>
  );
}
