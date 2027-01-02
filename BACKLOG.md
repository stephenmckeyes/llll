# Mission: current backlog

Loaded into every session, so keep it under about 120 lines. How finished features work, with their
migration numbers, is in docs/BACKLOG-HISTORY.md: search it before changing one. When something here
is done, move its details there and delete it from this page.

## Rules that are easy to break

- **Migrations:** next is **0140**. SQL files in `lib/db/migrations/`, applied with `npm run db:apply`.
  Don't use `drizzle-kit generate` (its snapshots are out of sync).
- **Database functions** start closed (0125): a new one the app calls needs `GRANT EXECUTE ... TO authenticated`, and must
  check `auth.uid()` itself. `is_community_member`, `is_community_leadership`, `has_community_permission`,
  `can_manage_invitation`, `_invitation_audience_grants` and `_invitation_invited` are decided in schema `private`; the
  `public` ones only pass the question on.
- **1,000 rows:** the database returns at most 1,000 rows per request and drops the rest silently.
  Anything that grows with days × activities, or the adventure catalog, goes through `allRows`
  (`lib/supabase/all-rows.ts`) with an order that ends in a unique column.
- **Speed:** `createClient` is shared within one page load (`lib/supabase/server.ts`). The Day view renders
  91 days (`lib/domain/day-window.ts`), Week 19 weeks, Month 31 months, Year 9 years. By the hour, only days near the screen draw their hours.
  `app/page.tsx` reads the activities once and hands them to every view. Topping up runs behind the page (`after`), so
  whatever saves an activity writes its first `FILLED_AHEAD` days itself (`firstDays`).
- **One calendar base:** personal, friend and community calendars share components (`WeekScroll`,
  `WeekBoard`, `HoursWeek`, `HoursDay`, `MonthCell`, `YearMiniMonths`, `DayList`, `GridTable`). Change one, change all.
- **Topping up repeats** counts on from the last one or the start date (`datesToAdd`), never from today, or they drift.
- **Add Activity is short on purpose** and shows all it has: no "+ More options", no settings for it (both tried, taken out).
  How often is a dropdown, yes or no is one checkbox (`Check`), Show streak only when it repeats. Groups use the same form. Editing is the same form, on its
  own page (`app/activities/[id]/edit`), and everything reads it through `lib/domain/activity-form-data.ts`.
- **Changing a rhythm** only remakes days that would land differently, counting from the start date (`edit-activity.ts`).
- **Not a choice:** a missed activity is pushed to tomorrow (`lib/domain/after-miss.ts`), and you mark things done yourself,
  imported and group ones too. Only what was already past when imported comes in done. In a new group activity everyone marks their own.
- **Tags are off** (`TAGS_ON` in `lib/domain/tags.ts`): hidden everywhere, still saved. Don't delete them.
- **Where** (`place`) is part of the activity: friends it's shared with see it. The priority, "glad" and day notes (0129) are private.
- **Completing in place:** `completeInstance` / `missInstance` don't revalidate, so rows don't jump.
- **Overlaps** (`clashes` in `lib/domain/day-hours.ts`) are amber wherever hours are drawn. Amber means nothing else there.
- **Celebrations:** whatever completes something calls `celebrate()` (`lib/ui/celebrate.ts`), never Missed. Confetti is the default and stays silent.
- **Look:** trail-map greens are theme variables in globals.css (the `zinc` steps are redefined there),
  National Park for headings, `trail-top` on a page with a title, `Avatar` for people and groups, `DateBar` with a `DateField` in it above every calendar (the calendar's own title is your goal), `LevelTitle` (with Find a coach) on every level page, the `tap` class for small controls, `BackButton` to go back,
  `ViewBar` at the bottom of Calendar, Streaks (Day, Week, Month, Custom) and Total View, for friends and groups too, and nothing like it on top.
- **Location:** the device is never asked where it is (blocked in `next.config.ts` too). Distances go from the one
  city a person saves (`home_cities`, 0124; `readHomeCity`). A pin on an adventure or invitation is that place, not the person.
- **Outside servers:** Nominatim and the OpenStreetMap ones are for light use: one request at a time, stop
  when they say busy. Push keys live only in `push_private.config`, never in this PUBLIC repo.
- **Adventures** added or edited by a non-admin always go back to 'pending' (the `adventures_guard`
  trigger), scripts included. Bulk drafts go in with `scripts/import-trails.mjs`.
- **Levels** (docs/LEVELS.md): one objective 1–99 scale, private, never a merged number, never a lock. The first page is
  about five rows (the mission's, starred, last done) with the four parts always in a bar at the bottom. The popup after a workout only says what went up.
- **Missions** (`/mission/new`, `lib/domain/mission.ts`) are the start and the tutorial: no tour, no first-week card, one next step at a time. What's filled in must survive a reload (`lib/ui/page-draft.ts`): an update going live causes one. Everyone gets one finish-line question (`lib/domain/finish-line.ts`), answered already when the goal says it; the goal and the week are never shown as one.
  Races that fit the words (`lib/domain/races.ts`) are offered under the box; their own words always go on. Too much is said (`cautions`), never refused.
  A race is an adventure with `event_url` (0136); its date only ever comes from the organizer. Pages scroll with `scrollToTop`, not `window`.
- **Workout plan:** its activity's days carry their own name, notes, time and workout (`planOn`), written when the plan is saved and by the top-up. It's edited in Levels, never in the form.
  The plan stores one week and `grow`; each date works out its own (`workout-growth.ts`). Made with a guide (`/levels/workout/new`, rules in `workout-guide.ts`), for up to four goals. Tests are named "TEST: …". Rest and split notes inform, never block.
- **Sleep and food from the calendar** (`health-taps.ts`): their activities fill in the page; what's typed on the page wins. One of them at a time.
- **Quotes** end finished reviews (`lib/domain/quotes.ts`). Change docs/QUOTES.md with it. Only real ones, checked at the source; nobody controversial unless the user adds them.
- **Nutrition** is a rough guide, kept small: one "cooked" per food, raw and dry weights are worked out (`beforeCooking`), not new foods.
- Every new feature names who asked for it and what it replaces (docs/REPORT-2026-12-27.md, whose advice
  is no new features until 5 friends have used it for two weeks).

## Decided by the user

- Live calendar linking (Google, Outlook, Apple) comes right after the app is in an app store, not before. Then the nutrition and fitness
  apps that do that part better: ours is motivation and linking activities to levels, with the 80/20 of the rest.
- Tags: "not all tags are skills, but all skills should be tags"; they're for finding things. Out of the app until needed.
- Coaches stay (payments deliberately last). "Unlabeled" keeps its name. Groups, clubs and guilds are ONE thing: a group that is
  private or public. Every group has the same standard pages for now.
- "Plans" and the jump master idea are a separate product (docs/PLANS-2026-12-28.md).
- **Head start** (wanted, later): the road to an adventure opens with what you've already done counted. First levels and
  adventures have to be good enough to plan from.
- **Part done** (wanted, later): only for things with an amount (minutes, reps, pages), where it would help someone improve.
- Sharing is open on purpose: what someone shares, their friend sees in full (Dec 30).
- Live weather on adventures: dropped. Skydiving as a level: dropped for now; the drop zones stay in Adventures, next to more of other types.
- Skills support adventures and nothing else (Dec 31). They have five steps, not 1–99, and only exist where
  places are already rated for them.

## Waiting for the user's say

- Dropped unless asked again: a Start button, and "When X" as its own box (time and place already are the cue).
- Hiding custom ranks; cheers; one streak repair a month; friend nudges on "done" only.
- Deleting unused database leftovers (the list is in docs/BACKLOG-HISTORY.md, under "Unused in the database").
- Avalanche terrain and season on adventures; asking about terrain right after an outing; a "Good next
  ones" sort.
- An email sender in Supabase, needed for "forgot password".

## Next up

- Home-made skills (wanted: each person picks a number or words).
- Pasting between Mission and any AI, then a connector that can only suggest (docs/PLANS-2026-12-28.md).
- Trails: 55 specs still unmeasured (`"osm": true` in `scripts/data/specs`), and five held back for a wrong route
  or elevation: Byron Glacier, Crow Pass, Bird to Gird, Near Point and Albert Loop.
- Load adventures by map area before there are about 1,000 (713 with the races, Dec 31).

## Open ideas, by area

- **Gyms as adventures** (wanted): gyms with free weights, with things to do there such as "Squat 400 lb" or "Bench 315".
- **Adventures:** one adventure done several ways (hike, run, bike); group planning beyond invitations;
  hand-made storyline roads.
- **Invitations:** saved friend groups, removing someone who joined, attendees seeing who's going; a repeating
  online copy can be an hour off in weeks when two countries change clocks on different dates.
- **Notifications:** group chat pushes, watched-friend pushes, quiet hours, snooze. True hold-to-complete, a
  Lock Screen widget and dropping "from Mission" on iPhone need a native app.
- **Workouts and forms:** effort per set (RPE) and % of your one-rep max worked out for you (both wanted), plate math; conditional questions, edit history, a page
  of charts with date and tag filters.
- **Grid:** "2/3 done" per week for "3 times a week"; one column per week for long ranges; other pictures (river
  with dams, a line for numbers, one calendar with dots).
- **Groups:** members and activity feed as page sections, what outsiders see per section, a public page at
  `/c/<handle>`, marking on the group copying back to your own calendar. Guild tracks: deferred.
- **Reviews:** share one with a friend or coach, group reviews, notes.
- **Accounts:** two-step sign-in, "forgot password", default visibility.
- **Phone polish:** 44-pixel touch targets everywhere, Year view columns on small screens, tiny text.
- **AI helper inside the app:** drafts you approve, check-ins, coaching from your patterns. Off by default.
- **At much larger scale:** compute repeating activities on the fly instead of storing about a year of rows.
- A missed activity that rolled forward shows only under its original day.

## Quirks

- The database is backed up daily and kept 7 days (Supabase Pro). Check there's a fresh backup before a migration that changes
  existing rows. The daily `/api/ping` in `vercel.json` is only needed on the free tier, which pauses when idle.
- Two tabs in one browser share a login. To test two accounts, use a private window or another browser.
- "Today" on the server uses the profile's time zone in newer code and UTC in some older code.

## Working toward

A sandbox: defaults that just work, with every behavior adjustable, built from a few simple pieces
(activities, rhythms, tags, goals, levels) instead of one-off features. New behavior is opt-in.
