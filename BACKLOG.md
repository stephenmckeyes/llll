# Mission: current backlog

Loaded into every session, so keep it under about 120 lines. How finished features work, with their
migration numbers, is in docs/BACKLOG-HISTORY.md: search it before changing one. When something here
is done, move its details there and delete it from this page.

## Rules that are easy to break

- **Migrations:** next is **0128**. SQL files in `lib/db/migrations/`, applied with `npm run db:apply`.
  Don't use `drizzle-kit generate` (its snapshots are out of sync).
- **Database functions** start closed (0125): a new one the app calls needs `GRANT EXECUTE ... TO authenticated`, and must
  check `auth.uid()` itself. `is_community_member`, `is_community_leadership`, `has_community_permission`,
  `can_manage_invitation`, `_invitation_audience_grants` and `_invitation_invited` are decided in schema `private`; the
  `public` ones only pass the question on.
- **1,000 rows:** the database returns at most 1,000 rows per request and drops the rest silently.
  Anything that grows with days × activities, or the adventure catalog, goes through `allRows`
  (`lib/supabase/all-rows.ts`) with an order that ends in a unique column.
- **Speed:** `createClient` is shared within one page load (`lib/supabase/server.ts`). The Day view renders
  91 days (`lib/domain/day-window.ts`), Month 31 months, Year 9 years.
- **One calendar base:** personal, friend and community calendars share components (`WeekBoard`,
  `HoursWeek`, `HoursDay`, `MonthCell`, `YearMiniMonths`, `DayList`, `GridTable`). Change one, change all.
- **Topping up repeats** counts on from the last one or the start date (`datesToAdd`), never from today, or they drift.
- **Add Activity is short on purpose** (`lib/domain/form-parts.ts`): a new field goes behind "More options" and gets a
  switch in Settings. A field that's in use always shows.
- **Completing in place:** `completeInstance` / `missInstance` don't revalidate, so rows don't jump.
- **Look:** trail-map greens are theme variables in globals.css (the `zinc` steps are redefined there),
  National Park for headings, `DateField` for the date in a calendar's bar, the `tap` class for small controls.
- **Location:** the device is never asked where it is (blocked in `next.config.ts` too). Distances go from the one
  city a person saves (`home_cities`, 0124; `readHomeCity`). A pin on an adventure or invitation is that place, not the person.
- **Outside servers:** Nominatim and the OpenStreetMap ones are for light use: one request at a time, stop
  when they say busy. Push keys live only in `push_private.config`, never in this PUBLIC repo.
- **Adventures** added or edited by a non-admin always go back to 'pending' (the `adventures_guard`
  trigger), scripts included. Bulk drafts go in with `scripts/import-trails.mjs`.
- **Levels** (docs/LEVELS.md): one objective 1–99 scale, private, never a merged number, never a lock.
- Every new feature names who asked for it and what it replaces (docs/REPORT-2026-12-27.md, whose advice
  is no new features until 5 friends have used it for two weeks).

## Decided by the user

- Coaches stay. "Unlabeled" keeps its name. Groups, clubs and guilds are ONE thing: a group that is
  private or public. Every group has the same standard pages for now.
- "Plans" and the jump master idea are a separate product (docs/PLANS-2026-12-28.md).
- Home-made skills are wanted: each person picks a number or words. Not built.
- Live weather on adventures: dropped. Skydiving as a level: dropped for now; the drop zones stay in Adventures.
- Levels has four areas: Fitness, Sleep, Nutrition, Skills. Skills have five steps, not 1–99, and only exist where
  places are already rated for them.

## Waiting for the user's say

- Drafts waiting on Adventures, one approve button per type: 191 drop zones, 33 ski areas, 12 surf spots, 12 rivers.
- Hiding custom ranks; cheers; one streak repair a month; friend nudges on "done" only.
- Deleting unused database leftovers: the skydiving log (`skydive_log`, jumps and freefall on outings, 0122), XP and tag skills (0099, 0104), old single-activity coach
  templates (0074), member-share / auto-add in groups, the food survey, `adventure_reviews`, goals (`goal_target`,
  `goal_period`, `goal_metric`), `add_activity_density`, `default_untimed_open`.
- Avalanche terrain and season on adventures; asking about terrain right after an outing; a "Good next
  ones" sort.
- An email sender in Supabase, needed for "forgot password".

## Next up

- From docs/REPORT-2026-12-30.md, if you agree: "Next up" with a tiny first step, and "Glad I did it?" shown back next time.
- Hours by tag in the weekly review; if that doesn't make tags useful, cut them down to a color.
- Refreshing a linked calendar daily, once someone brings theirs in twice.
- Home-made skills (number or words).
- Pasting between Mission and any AI, then a connector that can only suggest (docs/PLANS-2026-12-28.md).
- Trails: 55 specs still unmeasured (`"osm": true` in `scripts/data/specs`), and five held back for a wrong route
  or elevation: Byron Glacier, Crow Pass, Bird to Gird, Near Point and Albert Loop.
- Load adventures by map area before there are about 1,000.

## Open ideas, by area

- **Adventures:** one adventure done several ways (hike, run, bike); group planning beyond invitations;
  hand-made storyline roads.
- **Invitations:** saved friend groups, removing someone who joined, attendees seeing who's going; a repeating
  online copy can be an hour off in weeks when two countries change clocks on different dates.
- **Notifications:** group chat pushes, watched-friend pushes, quiet hours, snooze. True hold-to-complete, a
  Lock Screen widget and dropping "from Mission" on iPhone need a native app.
- **Workouts and forms:** supersets, effort per set, plate math; conditional questions, edit history, a page
  of charts with date and tag filters.
- **Grid:** "2/3 done" per week for "3 times a week"; one column per week for long ranges; other pictures (river
  with dams, a line for numbers, one calendar with dots).
- **Groups:** members and activity feed as page sections, what outsiders see per section, a public page at
  `/c/<handle>`, marking on the group copying back to your own calendar. Guild tracks: deferred.
- **Coaches:** payments (deliberately last).
- **Reviews:** share one with a friend or coach, group reviews, notes.
- **Accounts:** two-step sign-in, "forgot password", default visibility.
- **Phone polish:** 44-pixel touch targets everywhere, Year view columns on small screens, tiny text.
- **AI helper inside the app:** drafts you approve, check-ins, coaching from your patterns. Off by default.
- **At much larger scale:** compute repeating activities on the fly instead of storing about a year of rows.
- A missed activity that rolled forward shows only under its original day.

## Quirks

- Supabase's free tier pauses after about 7 idle days; `vercel.json` runs `/api/ping` daily to prevent it.
- Two tabs in one browser share a login. To test two accounts, use a private window or another browser.
- "Today" on the server uses the profile's time zone in newer code and UTC in some older code.

## Working toward

A sandbox: defaults that just work, with every behavior adjustable, built from a few simple pieces
(activities, rhythms, tags, goals, levels) instead of one-off features. New behavior is opt-in.
