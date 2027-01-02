# Mission: backlog history

Everything the backlog said up to 2026-12-29: how each feature was built, its migration, and old
ideas in full. NOT loaded into sessions. Search it (`grep -n "word" docs/BACKLOG-HISTORY.md`) before
changing a feature that already exists. The short current page is BACKLOG.md.

When something on the current page is finished, move its details here, newest first, under
"Finished since the split".

## Finished since the split

- **Several goals in one workout plan** (user, Jan 2; `MAX_GOALS` = 4). `grow.goal` is the first and `grow.more` the rest. Each sport's long day
  builds to its next goal and waits while another goal is near, then picks up where it was. Closing one goal keeps the plan for the others
  (`letGoOfPlanGoal`). The guide's last page, "How it'll go", comes from `lib/domain/workout-road.ts`: test week, building, easier weeks, the
  goal, after. The lifting test can be five heavy reps (suggested), a one-rep max or ten lighter ones. Every test says "TEST:". A plan
  with a sport it wasn't asked about asks for the longest one. Sets: the last one is the hard one (docs/REPORT-2027-01-02.md has why).
- **Sleep and food activities fill in their pages** (user, Jan 2): `lib/domain/health-taps.ts` reads the calendar's taps, nothing is copied.
  One "fills" activity at a time for each page (`FILLS`). Meals are one activity with a time for each meal, kept in step by `syncMeals`.
  What someone enters on the page itself wins. Half a night or some of the meals shows as a half dot.
- **Workouts in the review** (user, Jan 2): how many, on how many days, by day, week or month, and how far in each sport next to last time
  (these left "Logged results"). Levels that went up, before and after (`lib/domain/level-gains.ts`); what fell isn't mentioned. Adventures say how
  many were somewhere new. The adventure to try is now on the latest review of every length, and says so when there were workouts and no
  adventures. Still off with the same setting.
- **A quote ends each finished review** (user, Jan 2): `lib/domain/quotes.ts` picks by how it went and the time of year, and never says why.
  docs/QUOTES.md is the list for the user to look over; a test keeps the two the same. No setting to turn it off.
- **The workout plan is a guide** (user, Jan 2; replaces the empty editor someone without a plan used to get). `/levels/workout/new`
  (`guide.tsx`): what to improve (up to three), where you are now, what it's for, how much time, your week. Or paste one, or by hand.
  Nothing is asked that isn't used. The rules are in `lib/domain/workout-guide.ts` and pure: which workouts a week gets (`slotsFor`),
  the split ("No preference" first; one they pick gets the days it needs), what's in each (`RECIPES`, `DOSE`), which day (`placed` tries
  the orders and keeps the one with the fewest `restNotes`). The same notes show when something is moved. They inform, never block.
  Saving makes the goal too, or joins one you have; its weekly activities that the plan covers go to Archived.
- **A plan that changes as the weeks go by** (`lib/domain/workout-growth.ts`): one checkbox, on by default in the guide. It starts on a
  Monday with a test week, then three building weeks and an easier fourth (65%), and a lighter last week or two before the goal. Lifts add
  a rep a week for three weeks, then a little weight; the long day follows the same climb as a goal's (`longDays`); hard days get more
  repeats, never faster. Heavy triples in the last six weeks before a lifting goal. The plan stores only the first week and `grow`; each
  date works out its own (`sessionsOnDate`), so changing the plan changes everything ahead. Days are written all the way to the goal.
  After new results, "Use these weights" on the plan offers heavier ones (`withWeights`), counted from what the weeks already added.
- **Sized to the person:** an easy day stays under about 80% of what their longest outing takes, someone new to running gets 30 minutes
  with walking in it, and a long run never goes more than about 10% past the longest of the last month (a test holds it; short runs go
  by tenths of a mile for that reason, docs/REPORT-2027-01-02.md). A missed plan day now takes its workout along to the next day.
- **Back after a break** (`easeBack`; user's "recovery" and "individuality"): two weeks with nothing of the plan marked done, and the plan page
  and the goal offer to ease back in. It goes back as many weeks as were missed, to the start of a block, and says when they'd be ready if
  the date is now too soon. Never by itself: someone may just not have marked anything. The day of the goal has no workout.
- **Goals and the plan know each other:** a goal's page and the goal planner link to the guide with it filled in, the goal's chart draws
  the plan's long days, and moving the goal's date moves the plan's (`movePlanGoal`). Add Activity offers "Make it a full workout plan"
  under a workout (`lib/ui/plan-seed.ts`, this tab only, 30 minutes).
- **Pasting a workout plan** (`lib/domain/workout-text.ts`): days start a workout, lines with sets or a distance are exercises, and any
  other line goes into that workout's notes, so nothing is lost. Tried on plans in five styles (coach's notes, an AI's, a table, one line a day).
- **Food before cooking** (user, Jan 2: "dry rolled oats is not an option"). Cooked meat, fish, grains and beans can be entered as g raw,
  ounce raw, g dry or cup dry (`beforeCooking`): worked out, not stored, so the list didn't grow. Steamed, grilled and so on are the
  cooked food: USDA's retention table gives boiled greens 55% of their vitamin C and stir-fried 85%, but it moved none of three test plans
  by a level. Lines of a pasted plan that match nothing sit in their own meal with the closest foods to pick (`closest`).
  A food is only matched when everything before its comma was said, so "salad" asks instead of becoming potato salad: of 90 everyday lines,
  79 match and 11 ask. Ounces and pounds work for any food.
- **The workout editor has one layout for everything** (user, Jan 2; replaces a different row of boxes per kind). Sets, how much (reps,
  seconds, minutes or a distance), how hard (weight, climb or a pack) and rest, always in the same places, with what each is measured in
  picked right above its box (`exercise-editor.tsx`). One exercise can have its own unit (`distIn`: 200 m sprints among miles) or be
  planned by time (`timeSec`), and both are optional fields in the saved workout, so old ones read as before. A new exercise copies the
  last one's type, sets and rest. The name is a box with an arrow that always opens the list (`exercise-name.tsx`). A superset is
  `withNext` on the first of the two: no rest until both are done (`restAfter`), in the session's timer too.
- **Strength, power and muscular endurance share one foundation** (user, Jan 2: "they are all measured the same way"). Same sets, same
  seven areas, same exercises, read three ways (`says` in `lib/domain/strength.ts`). Each rep range measures one and shows a minimum for
  the others: 1–10 reps strength, fast lifts of 1–5 reps power, over 10 reps endurance. An area or exercise page switches between the
  three in place (`?as=`). Muscular endurance is now the weakest of push, pull and legs, like strength. Power is the best of a sprint and a
  lift that is fast or uses the legs.
- **The top of the calendar** (user, Jan 2; replaces the word "Mission", "‹ 2027" and a row of loose arrows). Your goal is the title, or
  "Set a goal". Under it one bar for every calendar (`date-bar.tsx`): the date between its arrows, Today only when you're elsewhere,
  Unlabeled on the right, then Plan and Review beside List and Hours. Friends' calendars and streaks use the same bar.
- **Find a coach on every level page** (user, Jan 2), in one title component (`LevelTitle` in `coach-link.tsx`), and coming back from a
  coach goes to that page. On Coaches the three steps are gone, a card opens the full profile, and Message is only there. A coach can take
  their own card down (0139); clients, chats and plans stay.
- **A goal and looking for adventures are two things** (user, Jan 2; "Plan it" is gone). Adventures opens with a green panel for your goal
  and "Find an adventure" under it. What was "mission" in front of people is "goal"; the app is still Mission, and the code still says mission.
- **Settings:** City and time zone are one page, and so are Calendar and data (user, Jan 2). The old addresses lead to them.
- **Editing:** "Just this day" and "Every day" are two large cards, and when moving the start moves the end, the end lights up (user, Jan 2).
- **One place control on Adventures** (user, Jan 1; replaces the "See what’s near you first" card, the city button and the state
  dropdown). One button beside the search box says where you are looking ("Near Anchorage", "Colorado", "Where?") and opens one box for
  a city, state or country (`app/adventures/place-picker.tsx`). States filter as you type (`areasMatching`); a city is looked up only when
  asked, and becomes the saved city. Choosing a city clears the state. Invitations, Missions and Settings keep `CityPicker`; the
  lookup itself is shared (`useCitySearch`).
- **Catching up is lighter, and only when it's needed** (user, Jan 1: "if you only didn't fill things out for the previous day or
  two this can be really annoying"). Unlabeled, and its line in Notifications, open `/catch-up` only when what's unfilled is on more
  than two different days; on one or two they go to the first of them on the calendar, as they did before the page existed, and the
  next tap goes on to the next one (`unlabeledInfo` and `unlabeledHref` in `lib/domain/unlabeled.ts`; `instanceId` on the resolved
  event). The page itself: the past week as circles under one row of weekdays, older weeks folded away and counted as missed, three
  words for a one-time thing (Did it, Today, Drop; "Another day" is gone), one Save and one Undo for all of it (`saveCatchUp`,
  `undoCatchUp`). One color, no boxes or lines. A one-time thing nobody said anything about stays unlabeled. A friend's or group's
  button only ever goes to the day.
- **The end date of a one-time activity is blank** unless it lasts several days (user, Jan 1). It's still saved as ending the day it
  starts; the form just doesn't show a date nobody typed (`endToShow`), so moving the day left the old one behind as the end. An event
  over several days keeps its length when its first day moves (`movedEnd`). Also fixes Once changed to Daily ending the same day.
- **Several food plans** (0138, user, Jan 1: "so they can see the effects of different diets they switch between throughout time").
  `food_plans` are the plans, `food_plan_starts` says from which day each was followed; `nutrition_plans` (one plan, a copy per day) was
  copied into them as "Plan 1" and is unused. With two or more, Nutrition shows the level of each stretch of days, off-plan days
  counted, and the plans side by side (`plan-compare.tsx`). Changing a plan changes it for its past days too: a different diet is a
  new plan, which can start as a copy. The day the current one started can be moved. It compares food only, nothing about the body.
- **The climb chart says what it is** (user, Jan 1: "confusing because it doesn't label the y-axis"): a title ("Your long run, week by
  week"), round distances at the side with the goal in bold on top (`distanceMarks`), and under the title in the planner why it rises
  and dips (`climbNote`). Same chart on the mission's page, without the note.
- **Celebrations** (user, Dec 31: "one where you can get confetti and some small celebration when you complete activities.
  Choose a default one that is fun but that doesn't make noise"). It replaces nothing: completing used to only turn the row green.
  Settings, Appearance has Confetti (what everyone starts with, silent), Fireworks (confetti, a firework and sound) and Plain
  (as before). Picking one shows it. It's kept on the device (`mission-celebration`), so a phone can have sound when a work
  computer doesn't. `celebrate()` in `lib/ui/celebrate.ts` runs from the row, the activity popup, the Grid's quick buttons, Review,
  catch-up, `/today`, the group calendars and a typed-in count that reaches the target. It starts at the last tap. Completing the
  last thing left today (`lastToday` in `lib/domain/last-today.ts`, tested: not with something missed, not "3 times a week", not
  when it's the only one) gets a bigger one and "All done for today!", and so does a finished mission. Nothing on a +1 that
  isn't the last. The pieces are drawn on a canvas that catches no taps and is gone when they are (`lib/ui/confetti.ts`, tested). With
  reduced motion they stand still and fade, and in sleep mode they're warm colors only. The sound (`lib/ui/chime.ts`) is made in the
  browser, no file: each one within two minutes of the last is a note higher. It plays along with music, and a silenced iPhone stays silent.
- **Races and events** (0136, user, Dec 31: "if you write something like "marathon"... help you select which marathon you are doing"):
  an adventure can be an organized event with a website, its next day and its distances (`event_url`, `event_on`, `races`), and
  triathlon is a type. The planner's box reads the words (`askedRace` in `lib/domain/races.ts`, tested: half and full marathon,
  5K to 100 miles, sprint to full triathlon; "save $5k" isn't a race) and lists the races that fit below, nearest first, then
  routes of about that length (`findPlaces` in `lib/domain/find-places.ts`, tested: the one they named first and once, nothing
  from another sport, and Mount Marathon is a place). The button under the box always goes on with their own words, so nobody has to pick. A race adds
  "Sign up for …" to the week, and a triathlon gets a long swim, ride and run that each grow.
  89 of them are in `scripts/data/races.json` (61 runs, 28 triathlons), put in as drafts with `node scripts/import-trails.mjs
  scripts/data/races.json`. Every website, date and distance was read on the organizer's own page on Dec 31, 2026; no date there
  means none here. A past date shows as "usually in October", so they can be refreshed once a year. The 29 races from
  `more-types.json` came before this and have no website yet. lostlakerun.org and louisvillemarathon.org belong to strangers now.
- **Mission changes** (user, Dec 31, ten points): "When do you want to do this?" on its own, past days refused; any number of days
  for the long one, with a popup and red when it isn't recommended (`cautions`); an optional time and place for the first day
  (`first-up.tsx`, saved like Plan does); "Choose an accountability buddy"; today's activities with Complete and Missed on top of the
  mission instead of "Open my calendar"; an open box on Adventures instead of the current mission.
- **What you just added glows** (user, Dec 31): saving an activity or a mission opens its first day with that row lit for three
  seconds (`?new=` on the Day view, `.just-added`).
- **Share on an activity** (user, Dec 31): friends on Mission one tap each, and the link or picture for anyone else
  (`share-activity.tsx`). It replaced "Send to someone" there. Web addresses in an activity's notes can be tapped.
- **The four parts of Levels in a bar** (user, Dec 31): replaced "More" (`areas-bar.tsx`, `/levels/all`, `lib/domain/my-levels.ts`).
- **Levels made small** (user, Dec 31: "highly intimidating right now... focus more on the activity and the levels are just
  resultant"): the first page shows what your mission takes next to what you've done (`lib/domain/needs.ts`, a flag on the bar at
  the level it needs), then only the levels you've starred or earned, then Sleep, Nutrition and Workout plan once they're in use.
  Everything else is behind **More**. Nothing there asks to be filled in; levels come from what gets logged. It replaced the
  page of four areas with every ability listed.
- **The popup after a workout** (user, Dec 31: "a popup showing the progress towards your level which relates to the adventure
  you're training for, or progress towards being able to do adventures you haven't even thought about"): `gains-popup.tsx`,
  `lib/domain/gains.ts` (tested). At most two levels that went up, the week's count for the mission, and adventures within 150 km of
  the saved city that just became "Ready". Only when something went up; it never shows a drop, and undoing the day takes it away.
- **Workout plan with real exercises** (user, Dec 31: "input the workout reps/sets/etc like you are on the add activity workout
  form"): the same editor as Add Activity (`exercise-editor.tsx`, shared). Each day on the calendar carries its own workout
  (`activity_instances.workout`), so it opens with "Start"; days without exercises stay one tap. "Find a coach" sits next to the
  plan. It replaced the free-text "What to do".
- **Links for people who aren't on Mission** (0135, user, Dec 31: "invite a friend who hasn't even made an account to be
  automatically friended", and share things with people not on the app): yourself, a mission, an activity, an invitation or an
  adventure (`ShareLinkButton`). It makes a picture and a link (`/join/<code>`) that opens without an account, with a calendar file
  and Google Calendar for people who only want it there. Joining through it makes you friends, shares what it was about, and goes
  straight there (`followShare`); the code travels with the account (`user_metadata.join`) until setup is done. A link lasts 30
  days, can be turned off, and shows only what `get_share_link` allows: no place or notes of an activity, no exact place of a
  private or online invitation, no levels. Whoever sent it hears about it in Notifications (`share_link_joins`) and by push.
- **Words running together**: the build drops the space at the edge of a text that has `&rsquo;` in it and runs over a line.
  `tests/jsx-spaces.test.ts` catches it. The calendar feed was an hour off on days the clocks change (`ics.ts`), also fixed.
- **Your week looks like something you can change** (a friend of the user's, Dec 31: went to change "20 minutes", and the page
  "closed" and saved the default). What happened, from the logs and reproduced: an update went live while they were on the page, so the
  save came back from a newer version and Next.js reloaded it, losing the steps after (`lib/ui/page-draft.ts` now keeps what's filled in, in
  that tab, for 30 minutes). Found on the way: Put it on my calendar could sit right where Next was, so a double tap could save a week nobody
  read (it ignores the first half second now), and the name with its minutes looked like plain text. Names are boxes now and minutes their own − 20 +
  (`minutes` on a `PlanItem`, written into the name by `withMinutes`).
- **A finish line for every goal** (user, Dec 31: SMART goals without a longer process, and "it isn't necessarily clear which is which" between the
  goal and what's on the schedule): one question, "What's the finish line?", for everyone. It took the place of "What do you want to get to
  first?" (only asked of goals like "learn Spanish") and of "How far do you want to go?". A goal that says it already has it picked ("Finish it",
  "Pass it", "Hit that number"), a race can "Beat a time", the rest get a few to pick, their own words or "No finish line", which skips the date.
  By when comes right under it, with three months suggested; an exam or an outing has its own day, so they say it. It's saved in the
  mission's plan (`finish`, no migration). "Study Spanish 20 minutes a day" is the week, not the goal: the finish line becomes the goal's name
  (`doesEach`). The week has the goal on top, the calendar's top line says "Goal:", and the goal's own day is "Goal: Learn Spanish" unless
  it's what you do that day (`goalDay`). It can be changed on the mission's page, not for a race or a distance, which the week is built on.
  Rules in `lib/domain/finish-line.ts`, tested. Relevance was left out on purpose (user).
- **The planner's back arrow** (user, Dec 31) goes to where they came from (`?from=`): Adventures (the same adventure), Levels or the mission.
- **The mission planner** (0134, user, Dec 31: "this could be a new centering of the app"): `/mission/new` asks what you're
  getting ready for (your own words, or an adventure near your city), where you are now and when, then lays out a week you can
  change, and offers to share it. It took the place of "Road to ___" (`adventure_roads`, never used by anyone), of the adventure
  link on the empty calendar, and of any tutorial: new people land on it after signing up. `/mission` shows the climb, one next
  step at a time (`nextStep`), this week, easier adventures on the way, and moves, finishes or stops it. The name and countdown
  sit under the Mission title. Rules: `lib/domain/mission.ts` (tested). Each long day is written once with its own size
  (`activity_instances.workout`, what Complete opens that day) and never past the date, so topping up leaves them alone.
  How the long day grows: a run at most 10% past the longest so far, because in 5,205 runners single runs beyond that went
  with more injuries (Frandsen 2025, https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110); on foot, by bike and in the water 15%,
  within the 10 to 20% a week and 80 to 90% of the goal that WTA suggests
  (https://www.wta.org/go-outside/trail-smarts/how-to/peak-conditioning); every fourth week easier.
- **Settings on top, and plainer rhythms** (user, Dec 31): the gear sits next to the bell (`top-buttons.tsx`), the bottom bar has
  four, the clock under Mission is gone. "Specific" is **Set days** (weekdays, every N days, rotations: the days are fixed) and
  "N per period" is **Flexible**, in Add Activity, Streaks and filters.
- **Catch-up page** (user, Dec 31, instead of a "start fresh" button): Unlabeled and its notification open `/catch-up`. Repeating
  ones are settled together (did some, let the rest go), one-time ones one by one: did it, move to a day, or drop. Nothing is
  added to today, rows stay with an Undo, and nothing revalidates while you work through it (`app/actions/catch-up.ts`).
- **What a new person sees** (user, Dec 30 night: find what could turn off new users): the front page says what Mission does, setup asks
  only a name and a username (`onboarding-form.tsx`, the time zone comes from the device), an empty calendar offers four activities
  that only need saving (`starters.ts`, `/activities/new?start=`), Adventures asks for a city first, "Specific" and "Daily" under an
  activity became its days, no empty Completed/Missed strip, no filters on an empty Invitations, and "group" everywhere. Why, with
  sources and what's still to decide: docs/REPORT-2026-12-31.md.
- **Food days and the workout plan** (0133, user, Dec 30 night): Nutrition asks how each of the last seven days went, with an honest
  check for a swapped meal; it replaced the Sunday form that only took a number of days. Levels, Fitness, Workout plan rates a week
  or a rotation on health alone and puts one activity on the calendar that shows each day's part. Rules and sources: docs/LEVELS.md.
- **Coaches open on the coaches** (user, Dec 30 night): the tab was two buttons and an empty list, behind a welcome popup. Now
  it's your clients and coaches, then everyone listed (filters only for what someone here coaches, a search from 8 coaches
  on), and "Coach others" at the bottom. Applying shows your card as people will see it while you type. "Verified" became
  "Listed", since nobody's qualifications are checked. Ending with a coach asks first. `coach-ui.tsx` has the shared pieces.
- **Hours, fourth go** (user, Dec 30 night): the days are stacked like List again, each with its own hours. What was slow
  the first time isn't there: only days near the screen draw (`useNear` in `hours-day.tsx`), the rest hold their exact height,
  and a day is `memo`. 84 ms to switch, 2,900 nodes, nothing moves while scrolling. **Overlaps**: an amber line across to
  the hours at the left with the time and "overlap" in bold, an amber bar for how long, "+2 ›" when some are off to the right
  (it scrolls there), and the count in the day's heading, on List too. Week outlines them. Done and missed don't count.
- **Add Activity, last form** (user, Dec 30 night): no "+ More options" and no settings for it. The title is large and
  without a box, Where and Notes are rows with an icon, and everything about when is one block. "Show streak" only when it
  repeats. Schedule preview is a banner that says the schedule in words and opens the calendar.
- **Streaks from the bottom bar** (user, Dec 30 night): Day, Week, Month, Custom there. Friends and groups have the same bar
  (`shared-views.tsx`) instead of tabs on top.
- **Nothing completes itself** (user, Dec 30 night; 0131): not imported events, not group ones. An import marks only what was
  already past as done. New group activities: everyone marks their own, and they have a Where (`set_community_activity_place`).
  The few old ones with one shared mark still work.
- **Review shows the whole day** (user, Dec 30 night; 0132 `day_notes.planned_at`): missed ones too, with "I did it". "Worth it"
  or "Not really" instead of glad (the column is still `glad`). Save, and "Save + Plan Today" before noon or "Save + Plan
  Tomorrow" after, only while that day hasn't been planned. Before noon it opens on yesterday.

- **Hours, third go** (user, Dec 30: "incredibly slow", and the next days beside a day read as the whole calendar). Day by the
  hour draws one day, and scrolls sideways only when things at the same time don't fit (7.5rem each, container query units);
  the arrows change the day in place. It drew 91 days with six more beside each: 6,518 elements, now about 150, and 287 ms to
  switch to it, now 26. Also slow: every clock time was worked out again (`formatTime` remembers now), each view read the
  activities again with every occurrence, and once an hour a year of repeats was filled in before the page showed.
  `loading-bar.tsx`: `LinkLoadingBar` in a link, `useGo` for the rest.
- **Add Activity, dropdown and checkboxes** (user, Dec 30): rhythm is a `<select>`; one "Show on Streaks" checkbox, on for
  anything that repeats and off for Once and Pick Dates until someone touches it; Form and Workout are two checkboxes, neither
  is one tap. Gone: pin, push or drop if missed, change the rhythm if missed, and by you / by itself / both. 0130 sets what
  completed itself back to being marked, events from another calendar aside. A missed day from last week lands today, not on
  another day that's past; daily and "3 times a week" add nothing; one day of a trip stays where it is.
- **Total View is one list** (user, Dec 30: "klunky"): a search box that looks everywhere, one row of filters with counts,
  Repeating and One time. The pin became a star on the row and in the details (`setStarred`, the `pinned` column): starred
  ones stay on top even when they're finished. Group by is gone. `total-list.tsx` is shared with friends and groups.
- **Streaks' range** (user, Dec 30) is a dropdown in the date row (`range-select.tsx`), not a bar on top; "⋯" has Calendar.
- **Review button** (user, Dec 30; 0129 `activity_instances.glad`, `day_notes`) beside Plan: what isn't marked yet (Done or
  Missed), "Glad you did it?" for what's done, and one line, "What would make tomorrow better?", which comes back on top of
  the next day's Plan. Today or yesterday. Plan then says "Glad 5 of 6 times" from the second answer on, and period reviews
  get a "Glad you did it" slide. `review-day-sheet.tsx`, `lib/domain/day-review.ts`. It's what "closing the day" became.
- **One adventure a week** (user, Dec 30; 0129 `adventure_picks`, `profiles.weekly_adventure`): the last slide of the latest
  weekly review. Near the saved city (120 km, else 250), at the person's level, every fourth week one to work toward, and
  something gentle when nothing is logged. Never one they did, were offered before, lack a certificate for, or that's out of
  season (a rough guess from the month, latitude and climb). Same one all week. "Add it" or "Not this one". No city saved:
  it asks for one. Nothing suitable: no slide. `lib/domain/weekly-pick.ts`; switch in Settings → Reviews.
- **Where belongs to the activity** (user, Dec 30; 0129): friends it's shared with see it, and so does a copy. In Plan it's
  always there. The first place becomes the activity's; a different one on a repeating activity is for that day only.
- **The priority is a star in Plan** (user, Dec 30), and nowhere else; one at a time.
- **Add Activity went back** (user, Dec 30: the rows that opened were "overcomplicated and more confusing"): plain fields,
  the rest behind "+ More options". `option-rows.tsx` is gone.
- **Hours, second go** (user, Dec 30): Week is a small map of free time ("3h"); a tap opens Day at that hour, marked for a few
  seconds (`?at=`). Day scrolls sideways to the next 6 days (names and start times). Things without a time sit beside a bar
  labeled "Any time".
- **Streaks and Total View** share the calendar's bottom bar; the "⋯" menu closes when you pick; Streaks' ranges are on top.
- **The look** (user, Dec 30): contour lines behind every page title (`.trail-top`, `public/contours*.svg`), initials in a color
  that follows the person (`avatar.tsx`) with a ring for the day they share, bigger section headings, drawn icons in
  Settings, softer corners, and empty states without dashed boxes. Calendars and chats stay plain.

- **A real hour grid** (user, Dec 30) replaces the first Hours view: to scale, so free time is empty space. Day is 48 px an
  hour, Week is seven columns at 36 px, both 6 AM to 10 PM and further when something needs it (`gridHours`). Overlaps sit
  side by side (`layoutLanes`, which gives short things room), a line for now, and today opens three hours back once it's
  past 1 PM. Hours is for planning, List for marking: a block opens the activity. Tapping an empty hour (your own calendar
  only) puts one of the day's untimed things there, or something new (`slot-sheet.tsx`). `hour-grid.tsx` has the shared look.
- **Endless weeks** (user, Dec 30): `week-scroll.tsx` for the personal, friend and group calendars, 6 weeks back and 12
  ahead in one query. It opens where it should with `lib/ui/use-land-on.ts`. The old DateNavigator is gone.
- **Plan button** (user, Dec 30) beside List | Hours; replaces "Set times" and the once-a-day question with its setting.
  Today or tomorrow (tomorrow after 8 PM), a time, how long, and where.
- **Where** (user, Dec 30; 0128 `place` on activities and occurrences): a few words the person types, never a location from
  the device. An occurrence's own place wins. Not in any sharing function.
- **One priority** (user, Dec 30; 0128 `profiles.priority_activity_id`): first and blue on every day in List, Week and Total
  View. Setting a new one replaces the old. Separate from Pinned, which is about finding things in Total View.
- **Editing is Add Activity** (user, Dec 30): `/activities/[id]/edit`, "Just Wed, Jan 6 | Every time" (`?on=`), one Edit
  button instead of two pop-ups. What only makes sense for the series isn't offered for one day; changing one day's
  reminders, missed rule, completion or form makes that day its own activity (`lib/domain/edit-one-day.ts`).
- **Add Activity, calmer** (user, Dec 30): the extras are plain rows that open in place, and "More options" stays put as
  "Fewer options". Settings → Add Activity shows a live copy of the form.
- **Tags switched off** (user, Dec 30): `TAGS_ON`. Every saved tag is still there.
- **Days that had already drifted, put right** (user approved, Dec 30): extra days removed and the rest moved back on their
  beat. The cause was the top-up fixed below; the old editor could do it too, and is now fixed as well.
- **Friends page:** Add a friend and Ask for help come first.

- **Bringing in a calendar** (user, Dec 30; `activities.import_uid` from 0126; 0127 keeps imports out of the outgoing
  feed, where they'd show twice). Settings → Calendar → Bring in your calendar, a second button at sign-up, and a row on
  the starter card. Code: `lib/domain/ics-import.ts` (reads .ics; only what's to come, at most 300 at a time),
  `calendar-link.ts` (the only hosts the server opens: Google, Outlook, iCloud), `import-rows.ts`,
  `app/actions/import-calendar.ts`, `app/settings/calendar/import/`. Files are read in the browser; links are opened once
  and never stored or logged. Repeats Mission lacks (the 2nd Tuesday, yearly) become one activity per date for a year.
  Imports complete themselves (`completion_mode` auto) and have no reminders, so a phone doesn't buzz twice.
- **Repeats kept drifting** (found Dec 30). Topping up the calendar restarted "every N days" and "N times per period"
  from the day after the last one, and in groups from today. Now `datesToAdd` in `backfill.ts`. Rows made before the fix
  were left as they are.
- **Hours** (user, Dec 30) replaces Timeline: a large List | Hours switch that answers at once (`lib/ui/hours-mode.tsx`, a
  cookie, no page load), a loading bar, colors by tag, a now line, free gaps and overlaps. `lib/domain/day-hours.ts`,
  `hours-day.tsx`, `hours-week.tsx`. Used by the personal, friend and group calendars.
- **Plan my day** (user, Dec 30; 0126 `planned_on/_time/_end_time` on occurrences). "Set times" on a day, or a question
  once a day if switched on. One day's time never changes the activity's usual one. "Not today" uses the activity's own
  missed rule. `plan-day-sheet.tsx`, `app/actions/plan.ts`.
- **A shorter Add Activity** (user, Dec 30; 0126 `add_activity_fields`): once, daily or days of the week, times and
  reminders. The rest is behind "More options"; Settings → Add Activity picks what shows from the start.
- **Goals removed** (user, Dec 30). "Complete N per week" is gone from the form, Day, Week, Month and Grid. Columns stay.
- **Quieter calendar** (user, Dec 30): Total View and Streaks moved into the ⋯ menu; Filters is off until switched on in
  Settings → Calendar. The friend page keeps its three tabs, since Total is what it opens on.

- **Supabase security check** (user, Dec 29; migration 0125, `lib/auth/leaked-password.ts`). 133 warnings, all read
  against the code. Fixed: anyone signed in could ask whether two people are friends or whether someone is in a private
  group; any member could mark a group's future as done; a rank could give itself every power (ranks are now up to
  leaders and co-leaders); public group calendars exposed the maker's account id; functions nothing uses, and triggers,
  were callable; leaked passwords are refused at sign-up and when changing one (Supabase's own switch needs the Pro
  plan). **Expected to stay on that page:** about 96 "SECURITY DEFINER can be executed" (the app's own functions, each
  checks who's asking), 4 for `anon` (calendar links, public group page, push sender, each needs a secret or a
  published group), `pg_net` in public (it can't be moved, and its tables aren't there), and leaked passwords (Pro).
- **One saved city instead of location** (user, Dec 29; migration 0124 `home_cities`, private, follows the account).
  Replaces "Near me", "My location", "Use my current location", choosing a spot on the map, the "Remember this
  location?" question and Settings → Location. Code: `lib/domain/city.ts`, `lib/supabase/home-city.ts`,
  `app/actions/city.ts`, `app/_components/city-picker.tsx`, `findCities` in `geocode.ts`, Settings → City.
  Used for: nearest first and distances in Adventures and Invitations, which "Nearby" invitations reach you
  (now 25, 50 or 100, in miles or km), and where an empty map starts.
- **Skills, certificates, gear** (user, Dec 29; migration 0123; details in docs/LEVELS.md). Code:
  `lib/domain/steps.ts`, `lib/domain/kit.ts`, `app/actions/kit.ts`, `app/adventures/needs.tsx`, `app/adventures/gear`,
  `app/levels/{skills,step,certificates}-view.tsx`. New adventure types: downhill, surf, dive. Adventure columns:
  `gear` (null = the usual for its type), `certificates`, `skill_min`, `skill_max`. Links `?fit=mine` and `?gear=mine`
  switch filters on. 57 starter places went in as drafts (`scripts/data/skill-places.json`, import-trails.mjs).
- **Approving drafts** is one button per type, so one kind can go live without the others.
- **Skydiving as a level** (0122) was removed; the unused table and columns are still in the database.

---


Captured ideas and follow-ups for future sessions. Not in priority order.
Imported by `CLAUDE.md` so every new Claude Code session sees this on
startup.

## Unused in the database (waits for the user's yes)

- The skydiving log (`skydive_log`, jumps and freefall on outings, 0122), XP and tag skills (0099, 0104), old single-activity coach
  templates (0074), member-share / auto-add in groups, the food survey, `adventure_reviews`, `adventure_roads`, goals (`goal_target`,
  `goal_period`, `goal_metric`), `nutrition_plans` (copied to `food_plans`), `plan_prompt`, `add_activity_density`, `default_untimed_open`, `rollover_missed_days`,
  `rollover_change_rhythm`, `add_activity_fields`, `auto_complete_community_past_due`, `completion_mode`, `auto_resolve`.

## Where things stand (2026-12-28) — read this first

docs/REPORT-2026-12-27.md: research on motivation, what works against people, a cut list, a
testing plan, security to-dos. **Its advice: no new features until 5 friends have used it for two
weeks.** Each new feature names who asked for it and what it replaces.
docs/PLANS-2026-12-28.md (plan only): next skills outside fitness and AI (copy and paste, then a connector
that can only suggest). **"Plans" and the jump master idea are dropped** (user: a separate product).
Home-made skills are wanted: each person picks a number or words. Certificates or typing first: open.
- **1,000-row limit:** the database returns at most 1,000 rows per request and drops the rest
  silently. Anything that grows with days × activities goes through `allRows`
  (`lib/supabase/all-rows.ts`), with an order that ends in a unique column.
- **Speed:** `createClient` is shared within one page load and asks the sign-in server once
  (`lib/supabase/server.ts`); the bell count streams in after the page. The Day view renders 91 days
  (`lib/domain/day-window.ts`), Month 31 months, Year 9 years.
- **Look:** trail-map greens as theme variables in globals.css (the `zinc` steps are redefined
  there), National Park for headings, `DateField` for every date picker. On Adventures and Invitations,
  sort, map and units live inside Filters.
- **Decided by the user:** Coaches stay (levels link to them); "Unlabeled" keeps its name; Groups,
  Clubs and Guilds are ONE thing, a group that is private or public (0119, old links redirect).
- **Awaiting the user's say:** hiding custom ranks, deleting old share / template / XP leftovers
  (plus the unused food survey + protein columns), cheers, one streak repair a month,
  friend nudges on "done" only.
- **Coach specialties** (0117): coaches pick from six; "Find a coach" on every level page opens
  `/friends/coaches/find?level=<key>`. A new specialty goes in coach-specialties.ts AND the constraint.
- **Drop zones:** 191 drafts in 44 countries and territories plus the US wait for "Approve all"
  (`scripts/data/dropzones.json`, added with import-trails.mjs). About 65 more had no working website or pin.
- **Trails:** all 256 approved. Specs live in
  `scripts/data/specs`; `scripts/measure-trails.mjs` measures them on official maps (USGS, Forest
  Service, Smokies, Shenandoah) and drops any that disagree with published figures. Specs with
  `"osm": true` are still unmeasured (55, the server was busy). The volunteer OpenStreetMap server blocked us for a second for
  retrying too fast: one request at a time, and stop when it says busy.
- **Races, swims, ski routes, rivers and climbs** (user, Dec 31: more of the other types, so skydiving stops taking over): 120
  drafts wait in Adventures (`scripts/data/more-types.json`, added with import-trails.mjs). Nothing is measured: every number comes from a
  named page we opened, linked in the entry, and is left out where the page doesn't give it. Climbs keep one grade (5.4 and up), with the
  exact one in the text. Only easy ski loops are "beginner". `tests/adventure-drafts.test.ts` checks sources and doubles within 2 km.
- **Hiking trails that are good runs** (user, Dec 31: pick Run and see those too; replaces tagging trails by hand): `goodRun` in
  `lib/domain/good-run.ts`, worked out each time and never saved. Up to 400 ft of climbing a mile, a mile or longer, done in a day, and
  nothing in the notes or a terrain check that takes hands (scrambling, ladders, long drops, knee-deep rivers, ice). 177 of 223 hikes.
  With Run picked they're shown as runs (`asRun`): running time, running level, a run on the calendar and in a mission (`&as=run`).
  "I've done this" has an "I ran it" checkbox on them (`adventure_completions.did_as`, 0137), which makes it a run in Levels.
- **Security** (migration 0114): column-level guards on profiles, friendships and messages.
- **Finishing something** turns the row green, moves its goal bar, or says "3 this week"
  (`completeInstance` returns the count). Rows keep their height so fast taps don't miss.
- **Small controls** use the `tap` class (globals.css): bigger touch area, same look.

## Adventures (v1 DONE, migration 0096)

A shared catalog of SPECIFIC outings ("Climb X", "Run Z trail", "Sunset at X",
"See buffalo at the reserve") — not long-term challenges (maybe later).
Anyone submits; a platform admin (profiles.is_admin) approves before it's
public (`set_adventure_status`; the `adventures_guard` trigger forces
non-admin writes to 'pending'; submitters edit/delete only while pending or
rejected — an edit resubmits). Each has: type, description, location (place
search on demand + map pin), skill level + skills-needed text, equipment,
length / distance / elevation, people needed, prerequisites (other adventures,
required or recommended), anything else. /adventures: List or Map
(`MultiPinMap`), search, filters (type, skill, done / not done, prerequisites
met, max length, max distance from a one-off location stamp — shared
`near-point` picker with Invitations, distances computed in the browser),
sort (A–Z, nearest, top rated, newest), km/mi toggle. Detail: map + Open in
Maps, ✓ prerequisites, "+ Add to my calendar" (the normal add form, prefilled,
hidden `adventureId` → `activities.adventure_id`; completing the copy marks
the adventure done via the `record_adventure_completion` trigger), "I've done
this" / undo, reviews (1–5 ★ + text, only once done; `get_adventure_stats`
shows ★ avg, count, "N done it"). Admin: "Waiting for your approval" on the tab
+ /notifications + nav badge. Verified: RLS/guard/trigger in a rolled-back
transaction; submit → pending, approve, list, map pin, detail, add to calendar
→ complete → ✓ done → review, live in the browser (test data deleted).
✅ **Sharing** DONE (migration 0097): the detail sheet has "Invite people" (the
real InvitationFormModal, prefilled) and "Add to a community" (the community
ActivityFormModal + a community picker, only where you can_add_activities;
defaults to per-member marking). `invitations.adventure_id` /
`community_owned_activities.adventure_id` keep the link: an attendee's calendar
copy, or a member's own per-member mark, marks the adventure done for them (a
shared one-mark completion credits nobody). Invitation cards link back via
`/adventures?open=<id>`. Also fixed: a multi-day outing now counts as done only
once no day is still open. Rules tested in a rolled-back transaction; the two
forms NOT yet clicked through in a browser.
✅ **Conditions, suggested edits, problem reports, people going** DONE
(migration 0098): dated condition reports (good / fair / poor / closed + note;
one per person per day; the list shows the latest if ≤14 days old). Non-admins
get "Suggest an edit" (the normal form; only changed fields are stored, merged
over the CURRENT entry on Apply) and "Report a problem"; admins see both in a
queue on the tab + /notifications + badge, senders see the outcome. "People
going" lists upcoming invitations to that adventure with joined / needed.
✅ **Hazards** DONE (migration 0112): reports list what was there that day (`HAZARDS`: closed,
wildlife, avalanche…) or "No hazards seen", replacing good / fair / poor. The list shows every
hazard from the last 14 days; a newer clean report never hides one. Lasting terrain (climbing,
cliffs…) stays a terrain check, now also in the outing popup.
✅ **Outings, minimum levels, map cards** DONE (migration 0108): "I've done this" is a
popup and can be logged any number of times (`adventure_completions` is a log with date,
time, rating + review; `adventure_reviews` is unused now). Stats count each person once,
by their latest rating. Invitations take "All levels" or a minimum level in one skill
(`min_level` + `min_level_skill`; the old `skill_level` column is unused). Posting
it (as yourself or as a community) puts it on your calendar and doesn't use a spot.
Adventures show the open invitations you can see (not Nearby-only ones: this tab never
sends your location). Map: first tap = card, second = page; one dot per trailhead.
Adventures imported without an owner go back to 'pending' on ANY non-admin update (the
guard trigger), including maintenance scripts.
IDEA: let one adventure be done several ways (hike / run / bike) and pick which when logging.
STILL TODO: real group planning beyond invitations.
Live weather: dropped per user (minor detail).

## Levels (running + hiking DONE, migrations 0106 + 0109 + 0110)

One kind of level only: 1–99, objective, same for everyone, self-reported. Rules,
tables and sources: docs/LEVELS.md; code: `lib/domain/levels.ts` (pure, tested).
Hiking, Sprint, Middle distance, Distance, Ultra; since 0121 also cycling, swimming, cross-country
skiing and climbing (tables + sources in docs/SKILL-BASELINES.md). Since 0122 climbs (by grade + walk in),
swims (by longest swim) and skis are compared too, and **skydiving** has license / jumps / freefall, no level. Levels are computed from results on
read (`get_my_level_results`): runs / hikes logged in a workout, hike / run adventures
marked done (optional time), and ones entered on /levels (`level_results`).
- **Layout**: /levels = favorites (first 2, then expand; `profiles.favorite_skills`) + Fitness,
  Sleep, Nutrition. Fitness → ability → skill (results, star, log button), one route
  `/levels/[key]`. Rules in `lib/domain/abilities.ts` + `health.ts` (pure, tested). An ability
  or skill with a level shows the way to the next one; how to FIND a level is said only on a
  skill page with no results. No reviews link on Levels.
- **Sleep + Nutrition** (redesigned in 0120, private). Sleep = a set bedtime + wake time and "nights on
  target", never a level (`sleep.ts`). Nutrition = one written week of meals scored 1–99 against FDA
  Daily Values (`nutrition.ts`; `plan-text.ts` = paste a plan / let any AI write it). Foods:
  `scripts/data/foods.txt` → `build-foods.mjs` → `lib/data/foods.json` (USDA + Canada, 698 foods, pills and powders last). Both put normal activities
  on the calendar via `health_changes`; the food-plan ones feed the level.
- **Strength** (0116, `lift_results` + `body_weights`, private): `lib/domain/strength.ts` (pure,
  tested). Total weight, ~50 exercises matched by NAME, so workouts count without setup. Strength
  = the weakest of push, pull, legs. Fitness lists every ability in one column; never merge them into
  one number.
- **Sports** have one color + emoji in `SPORTS` (`levels.ts`); running skills say "running".
- **Levels to update** (0110): no new result for `profiles.level_nudge_days` (default 60; NULL =
  never) → /notifications + badge, and one push that day at 9:00. Dismiss = until a newer
  result goes stale. `push_private.level_last_on` repeats the skill distances of `runSkill`.
- **Workout exercises have a type** (Sets / Run / Hike / walk): `exercise.type` in
  entries.ts, boxes in `cardio-fields.tsx`. Stored in metric; shown in the plan's unit.
- **Adventures** say Ready / Stretch / Not yet (`outlook.tsx`) + a filter; adding one to
  the calendar prefills a workout with its distance and climb.
- Levels are private for now, so there is nothing to mirror in the friend views.
- ✅ **Terrain + "Road to ___"** DONE (migration 0107): `lib/domain/terrain.ts` (five kinds × 3
  steps, all must be answered) and `road.ts` (suggested easier outings), both pure + tested.
  Only people who did an adventure can check its terrain; nobody checked = "Terrain not
  checked", never "none". Disagreement shows the harder answer and lands in an admin queue;
  "Set as admin" settles it until a newer check differs. Terrain beyond what you've done is
  highlighted; "I've done this elsewhere" clears it (private).
- **Trail drafts**: `node scripts/import-trails.mjs <file>` adds measured trails as pending
  drafts ("Approve all" on the tab). Compare elevations with a second source first: the
  open terrain tiles were off near Hope and Portage. Held back until checked: Byron Glacier,
  Crow Pass, Bird to Gird; also Near Point and Albert Loop (wrong route picked).
- NEXT (docs/REPORT-2026-12-26.md, awaiting the user's say): avalanche terrain + season, asking
  about terrain right after an outing, "Good next ones" sort, dropping Beginner–Expert; hand-made storyline roads; loading adventures by map area before ~1,000.
- Unused leftovers in the database from 0099 + 0104 (XP, tag skills).

## Reviews (v1 DONE, migration 0103)

/reviews: weekly (Mon–Sun) / monthly / quarterly / half-year / yearly, picked in
Settings → Reviews (`profiles.review_cadences`, default weekly + monthly). Each
is a set of tap-through slides (overall vs last period, trend, weekdays, most
consistent, needs attention, goals, logged results, tags, adventures);
slides with no data are skipped. Nothing is stored: `get_review_data` returns raw
rows for the period + the one before, `lib/domain/reviews.ts` (pure, tested) does
the math. A finished one shows on /notifications + badge until opened
(`review_seen`), and as a push at 9 AM local. Ideas: share a review with a
friend / coach, community reviews, notes on a review.

## Push notifications + reminders (v1 DONE, migration 0102)

Mission installs to the Home Screen (manifest + icons + `public/sw.js`, which
caches nothing). Settings → Notifications → "Turn on for this device"; kinds:
reminders, messages, friend requests + invitations, reviews. iPhone needs the
Home Screen app (iOS 16.4+), and an icon added BEFORE 2026-12-25 must be removed
and re-added.
- pg_cron runs `push_private.tick()` every minute: queues due reminders (every
  time of day × every reminder; untimed = 9:00 local; >15 min late is dropped)
  and reviews, then calls POST /api/push via pg_net. That route claims the batch
  with a secret, sends with `web-push`, removes dead devices. Triggers queue the
  social kinds. No message text is ever put in a notice.
- Keys + secret + site URL live only in `push_private.config` (no API role can
  read it; NOT in this PUBLIC repo). If the site URL changes, run
  `node scripts/setup-push.mjs https://new-site` (keeps the keys).
- **Today's activities as notices** (migration 0105): at `push_prefs.today_at`
  (default 08:00 local; NULL = only set reminders) every activity on for today
  arrives as its own notice (max 20, then "+N more"; only the first makes a
  sound). `push_private.today_items` is the one definition of "on for today".
  Android / desktop: pinned, with a Complete button (`sw.js` → POST /api/today,
  same path as the app). **iPhone: WebKit supports neither buttons nor pinning**,
  so a tap opens /today (one tap to complete). `TodayNotices` clears finished ones
  when the app opens and puts back unfinished ones when you leave it. True
  hold-to-complete on iPhone needs a native app. So do dropping the "from Mission" line (fixed text in
  WebKit, `WebPushDaemon.mm`, checked 2026-12-27), Time Sensitive alerts, and a Live Activity or
  Lock Screen widget that stays put. Declarative Web Push goes through the same code.
- STILL TODO: community chat pushes, watched-friend activity pushes, quiet
  hours, snooze.

## Invitations — follow-ups (v1 DONE, migration 0084)

- ✅ **Joining, chat, hidden details, time zones, chosen friends** DONE (migration 0113):
  - The online link / private directions live in `invitation_details` (RLS: whoever runs it +
    people going); `location_name` is what everyone sees. A private place needs a zip code or
    city, stored as a point rounded to ~1 km, for distance ("~3 km") and Nearby.
  - Audience 'people' = chosen friends (`invitation_invitees`), exclusive with 'friends'.
  - `join_mode` 'approval': ask → host accepts / declines → accepted = an attendee row without
    a calendar copy yet ("+ Add to my calendar"). Declined can't re-ask; the host can still accept.
  - Messages: one chat for everyone going + a private one per person with the host
    (`thread_user_id`). One waiting notice per chat. 15 s poll, only while open.
  - Online times: `time_zone` = the poster's; `lib/domain/time-zones.ts` (pure, tested) moves
    them to the viewer's profile zone in the list, copies and change notices. One time of day only.
    TODO: a REPEATING online copy keeps the time it was added with, so it can be an hour off for
    the weeks when two countries change clocks on different dates.
  - Best friends + your own friends order: `friend_prefs` (private to each person). The old
    `friendships.sort_order` is unused.
  - IDEAS: saved friend groups, removing someone who joined, attendees seeing who's going.
- ✅ **Compact cards + details, location types** DONE (migration 0111): a card is a few short
  lines; tapping it (anywhere but Open in Maps / View adventure) opens `InvitationDetails`,
  as does `/friends/invitations?open=<id>`. `location_kind`: public (a pin is required),
  online (http links are tappable) or private (text only). Only public ones have a pin,
  distance or the Nearby audience.

v1: Community → **Invitations** tab (`/friends/invitations`). A person or a
community (creator needs `can_add_activities`) posts an activity-shaped
invitation (shared ActivityFormFields; time + location REQUIRED) targeting
Friends / a Community / Nearby (radius around a pinned browser location) /
Anyone, with a skill level (All/Beginner/Intermediate/Advanced) and optional
spots. Viewers filter (search, source, community, skill, tag, date range,
distance; sort soonest/nearest/newest) and "+ Add to my calendar" copies it as
a personal activity with their own reminders + RSVPs (`invitation_attendees`,
capacity enforced in `join_invitation`). Leave archives the copy. Hosts can
Edit / Cancel / see Attendees. STILL TODO:
- ✅ **Geocode typed addresses / map pin** DONE — OpenStreetMap, no key.
  `geocodeAddress` (app/actions/geocode.ts) proxies Nominatim server-side on
  "Find"/Enter only (its policy forbids search-as-you-type), with an in-memory
  cache, ≥1.1s spacing per instance, a generic User-Agent, and only the typed
  text sent; `NOMINATIM_URL` env can point at a self-hosted instance.
  `LocationMap` (Leaflet 1.9.4 + OSM raster tiles, loaded client-only via
  `LocationMapLazy`) shows the pin + Nearby radius circle; in the form, tap
  the map to move the pin. Cards get "Map" (inline map) + "Open in Maps"
  (Google universal link → Maps app on phones). FOLLOW-UPS: OSM's public tile
  + Nominatim servers are for light use — if traffic grows, move to a paid or
  self-hosted provider (Mapbox/MapTiler/Stadia; swap TILE_URL + geocode.ts).
  ✅ Viewer "Choose on map" DONE: next to "Use my location", a picker (place
  search + tap-the-map, shows the distance-filter radius) sets the point the
  list is searched/sorted from ("📍 Near <place>"); remembered in this
  browser only.
  ✅ **Remembered location (consent-based)** DONE: a location is always a
  one-off stamp the user shares (device once, or a map pick) — Mission NEVER
  watches/re-reads the device in the background. On the first stamp a
  "Remember this location?" prompt asks; if yes, the stamp is saved on this
  device (lib/ui/saved-location-client, localStorage, never the server) and
  re-used on later visits until changed. Settings → Location toggles
  remembering + shows/forgets the saved spot. "Turn off" in Invitations also
  forgets it. Cross-device sync would need a server column — deliberately not
  done for privacy; revisit only if asked.
- **Real skill levels.** Skill level is a self-declared label + filter; there's
  no per-user skill. Tie to Levels / guild tracks when those land so
  "Intermediate+" invitations can be audience-gated, not just filtered.
- **Nearby is a discovery filter, not a security boundary** — the viewer's
  coords are client-supplied per query (never stored). Fine for v1; revisit if
  hosts need truly location-restricted visibility.
- ✅ **Change notices to attendees** DONE (migrations 0086/0087): a trigger on
  invitations writes a pending `invitation_change_notices` row per attendee
  (not the editor) when the host changes name/notes/schedule/times/tags/
  location (repeat edits merge, keeping the original "from") or cancels it.
  /notifications → "Invitation updates" shows from → to with **Apply changes**
  (syncs only the changed fields onto the copy; regenerates future pending
  occurrences, keeps the attendee's reminders + history), **Edit my copy**
  (opens the copy's next day), or **Keep mine**; cancellations offer
  **Remove from my calendar** / **Keep it**. Counted in the nav badge.
- ✅ **Notifications** DONE (migration 0088): `invitation_activity_notices`.
  A new invitation fans out a 'new' notice to the host's friends (audience
  friends) or the community's members (audience community) — public/nearby
  don't fan out. Joining clears your 'new' notice and tells the host
  ('joined'); leaving tells the host ('left'); a join→leave (or leave→rejoin)
  before the host looks cancels out. /notifications → "Invitations" (View /
  Dismiss / Dismiss all), counted in the nav badge. ✅ Editing to ADD an
  audience notifies just the newly reached people (0090). ✅ Per-user
  mute DONE (0091): Settings → Notifications → "New invitations" (Notify me /
  Don't notify me) → `profiles.notify_new_invitations`, honored by
  `_invitation_fanout`; joined/left + change notices unaffected.
- ✅ **Surface inside a community** DONE (migration 0089): an "invitations"
  member tab (page_layout key; in DEFAULT_PAGE_LAYOUT after Calendar, so
  default-layout communities get it; custom layouts add it in Settings → Page
  layout). `CommunityInvitations` loads client-side and renders the real
  `InvitationsTab` with a `scope` — only invitations hosted by / posted to that
  community, sources trimmed to All/Going/Mine, and "+ New invitation"
  defaults to hosting as the community (if the viewer can_add_activities) else
  posting to its members. The community tab strip now fits 5 tabs (incl.
  Settings) at phone width.
- ✅ **Multiple audiences** DONE (migration 0090): `invitations.audiences
  text[]` + `audience_community_ids uuid[]` (backfilled); the legacy
  `audience`/`audience_community_id` are derived by a BEFORE trigger (primary
  = broadest audience, first community). Visibility = union of audiences via
  `_invitation_audience_grants` (SELECT policy, can_view_invitation,
  get_available_invitations); the Nearby distance gate only applies when no
  other audience already grants the viewer. Every targeted community must be
  one the poster belongs to (community hosts: only their own). The listing
  only returns names of targeted communities the viewer is in / that are public
  (no leaking private group names to a friends-audience viewer). Form: toggle
  chips (Friends / Community / Nearby / Anyone — Anyone is exclusive) + a
  multi-pick community chip row; cards show "Friends · Run Club · Nearby (10 km)".
  Fan-out (0088) unions all audiences via `_invitation_fanout`. Tested in a
  rolled-back transaction (visibility, nearby gate, RLS, constraint, fan-out +
  added-audience notices) and the form in the browser (not posted).

## Structured-input activities (asked for)

✅ **v1 DONE (migration 0092) — Workout activities.** Shared schema with Form
activities: `activities.entry_kind` ('form' | 'workout' | NULL) +
`activities.entry_schema`, and each completion stores what was logged in
`completions.entry` WITH a snapshot of the plan (edits never break history;
exercise/field ids stay stable for charts). Validation is shared client/server
in `lib/domain/entries.ts`; actions in `app/actions/entries.ts`. Builder
(`EntryBuilder`: One tap / Form / Workout) is in the personal add (/new +
day-list modal) and Edit-rhythm forms; it loads the current schema before
rendering its inputs so a save can never wipe it. Workout = exercises × sets ×
reps-or-seconds × weight (kg/lb) + rest seconds. Completing opens a full-screen
guided session (`WorkoutSessionModal`): ✓ per set, rest countdown (−15/+15/
Skip; beep + vibrate at 0), elapsed timer, screen wake-lock, progress kept in
localStorage per occurrence until Finish/Discard. Logged sets show in the
activity modal ("Logged") and History (per-exercise top-weight / total-reps
trend chart + the full log). Verified live end to end (create → session → rest
timer → close/resume → finish → Logged → History chart).
✅ Edit a past workout's sets DONE: "Logged" → Edit opens a sheet with each
exercise's sets (reps/seconds, weight, done, + Set); `updateCompletionEntry`
validates against the session's plan snapshot and keeps its start/finish
times. Verified live (10·10 → 10·7 saved).
✅ "+ Exercise" mid-session DONE — kept on that completion's plan snapshot only
(`planWithExtras`), never added to the activity's plan.
STILL TODO: supersets/circuits; per-set RPE; plate math. ✅ Friend view DONE
(migration 0101): a shared activity's detail shows the whole workout / form,
what was logged, and the history charts (`SharedEntries`); logged results need
the owner's "share progress", like occurrences do.

Asked for. A richer completion type where completing an activity captures
structured, progressive data — e.g. a **workout**: per-exercise sets × reps (and
weight), with a built-in **rest timer** that counts down between sets as you
progress through the session, and logs what you did. Think "guided session"
rather than a one-tap verdict. Overlaps with the Form-type activities idea
(structured fields) but is more interactive/stateful (a live session UI + timer
+ per-set logging that persists for charting later). Pick up as its own phase;
decide shared schema with Form activities (both need per-completion structured
data: `completion_form_responses`-style jsonb, plus maybe a `session_log` for
set-by-set entries). Out of scope for v1 of coach plans.

## Goals with progress bars on the calendar (asked for)

- ✅ **v1 DONE (migration 0083) — DAY VIEW.** `activities.goal_target int` +
  `goal_period` ('week'|'month'|'total'). A "Goal" field in the Add/Edit
  Activity form ("Complete N times per week/month/total"; blank = no goal),
  parsed via `parseGoalFromForm` and persisted in create/draft/edit. The
  personal **Day view** row shows a thin progress bar (`GoalBar` in
  instance-row) filled by completed-occurrence-count in the current period ÷
  target (turns emerald + ✓ when met). DayView computes the count in its own
  query (only when a shown activity has a goal → no cost otherwise). Threaded
  through the Day/Timeline/Grid activity selects + `DayInstance.goalProgress`
  so editing from those surfaces doesn't wipe the goal. Hidden in the
  community + coach-template forms (`showGoal={false}`). NOTE: 0083 is a hard
  dependency (columns are in the main activity selects, like completion_mode) —
  apply it or the day view / create / edit error.
- STILL TODO:
  - ✅ **Grid row** DONE: the personal Grid's activity column shows a compact
    GoalBar (shared `app/_components/goal-bar.tsx`, also used by the Day row)
    computed from the Grid's existing ≤today history — no extra query.
  - ✅ **Week/Month calendar surfaces** DONE: pills are too small for a bar
    each, so a `GoalStrip` sits above the grid — one chip per goal activity
    (name, X/Y, thin bar). Week = progress for the viewed week ("This week" /
    "Wk of Nov 23"; month goals → that month); Month = today's periods (the
    Month view scrolls across months). Shared `GoalField` now also gives the
    standalone /activities/new form the Goal section it was missing.
  - ✅ **Value-based goals** DONE (migration 0093): `activities.goal_metric`
    ('f:<fieldId>' = a form Number answer, 'x:<exerciseId>' = a workout
    exercise's reps/seconds; NULL = count). The Goal row's "times" becomes a
    dropdown of the activity's numbers ("Complete 20 [km · Distance] per
    week"), fed live by the entry builder; the server re-checks the metric
    against the submitted schema. Progress sums each logged entry in the
    period (every +1 submission counts) via the shared
    `lib/domain/goal-progress.ts` loader, now used by BOTH the Day view and
    the Grid (GoalBar shows "5.2/20 km"). Verified live (create → log 5.2 km →
    Day + Grid show 5.2/20 km → Edit rhythm prefills the metric).
  - **Color by tag** — the bar is currently neutral/emerald; could tint by the
    activity's first tag like the calendar banners.
  - Friend-view parity (the friend's goals on their shared calendar) — deferred
    like the streak-on-calendar chip; needs the friend's goal data.

## Calendar UX fixes (asked for)

1. ✅ **"Missed" instant refresh** DONE. Cause: `missInstance` called
   `revalidatePath("/")` when it rolled something forward (a one-off moved to
   the next day, or a make-up occurrence), and a revalidating server action
   re-renders the page at once → DayList's `resolved` map reset and the row
   jumped away. It now only persists, like `completeInstance` (the activity
   modal still `router.refresh()`es itself). Rollover is unchanged — it shows on
   the later day after the next navigation. In-place **Unlabel** now also UNDOES
   the rollover: InstanceRow keeps the miss result and passes it to
   `unlabelInstance(id, undo)`, which moves a rescheduled one-off back to its
   original day and deletes an untouched make-up occurrence (a "rollover and
   change rhythm" shift is NOT undone). Verified live on a one-off: Miss keeps
   the row (Comment/Unlabel), Unlabel restores today (also when tapped
   immediately). Community collective Miss still auto-revalidates (separate
   server action) — fine for now.

2. ✅ **Activity-title display setting** DONE. Settings → Appearance →
   "Activity titles": Wrap [default] / Cut off (…) / Smaller text (smaller
   font, still wraps if needed). localStorage (`mission-title-display`,
   `lib/ui/title-display-client.ts`), applied as `data-title-display` on <html>
   (pre-paint in the layout <head> script, re-asserted by ThemeApplier) and
   styled in globals.css on `.activity-title` — CSS-driven so server-rendered
   banners + friend/community calendars all honor it. Tagged: Day-list row name
   (InstanceRow), Week banner (non-span), Month banner (non-span). NOT tagged:
   multi-day span bars (name spans several cells) and Timeline blocks (fixed
   height). Possible follow-up: a `profiles` column if cross-device is wanted.

## Design direction — sandbox / maximize customization (asked for)

Guiding principle, not a single feature: make Mission a **sandbox** — sensible
preset defaults that work out of the box, but deep customization so it can be
bent to many uses. The user's analogies: Minecraft has a "correct" way to play
but tons of options; Excel is "meant for" data but people build calendars, trackers
and apps in it. The more the core is kept **as basic as possible with the ability
to customize on top**, the more utility it has.

Concretely, bias future work toward:
- **Defaults that just work** for a first-run user (don't force config), with
  every behavior overridable in settings (per-user, and where it makes sense
  per-activity / per-community).
- **Composable primitives** over bespoke features: activities, rhythms, tags,
  completion types, goals, streak modes, calendar display toggles are all "knobs"
  — keep adding knobs rather than hard-coding one workflow.
- **Repurposability**: the same calendar/grid/data should support habit tracking,
  plain scheduling, workout logging (structured-input), group coordination,
  coaching, etc. — already trending this way (completion modes, auto-resolve for
  scheduling-only, community vs personal, form/structured activities on the
  roadmap).
- When adding a feature, prefer exposing it as an **opt-in setting** with a
  conservative default over changing everyone's baseline. (The recent
  streak-on-calendar + goals work follows this: off/blank by default, opt-in.)
Review the existing settings surface periodically and surface more of the
hard-coded choices as user options.

## Richer coach profiles (asked for, mostly done)

Asked for alongside the plans rework.
- ✅ **Full profile page** DONE — `/friends/coaches/[coachId]` shows photo, bio,
  price, rating summary, Message, all reviews, and the coach's public plans.
  `getCoachPublicProfile` (reuses the verified-only directory RPC),
  `getCoachPublicPlans` (coach_plans public + activities, via 0081's public-
  select RLS — no new migration). Directory cards link to it (name + "View
  profile"). Engaging from the profile goes through the same client-disclaimer
  gate. Verified live (profile renders; empty plans/reviews states show).
- ✅ **Full reviews section** DONE — the profile lists every review (not just the
  directory card's avg + small expander), via the existing `get_coach_reviews`.
- ✅ **Public plans section** DONE for the public/free case — a coach marks a plan
  `visibility='public'` (toggle already in the plan editor) and it appears on
  their profile, expandable to preview its activities (read-only).
- ✅ **Per-client plan grants** DONE (migration 0100, `coach_plan_grants`): on a
  private plan the coach toggles which active clients can preview it; it shows
  on the coach's profile as "Shared with you" and stops when coaching ends.

## Recently done

- ✅ Total View buckets by real state (migration 0094): **Active** = still on
  your calendar (an upcoming pending occurrence, or a past-due one awaiting a
  verdict in 'mark' mode — `get_live_activity_ids`); **Archived** = ONLY what
  you chose to keep (`activities.keep_archived`; drafts too; old hand-archived
  rows backfilled); **Past** = everything else (finished, missed, ended rhythms,
  dropped to Past). Drop now asks "Move to Past / Save to Archive" with a big
  default Cancel (`DropChoiceModal`, Day modal + Total View); Total View rows
  get Move to Archive / Move to Past. Fixes: a multi-day "Once" no longer
  archives after its first day (maybeAutoArchive waits for no pending days,
  also on the miss path); Unlabel undoes a one-off's auto-archive. Friend
  Total parity DONE (migration 0095): `get_shared_activity_buckets` returns
  only the bucket label per shared activity; the friend Total has the same
  Active / Past / Archived filter + grouping + badges.
- ✅ Invitations tab (migrations 0084 + 0085): Community → Invitations. People
  or communities post activity-shaped invitations (time + location required) to
  Friends / a Community / Nearby (radius) / Anyone with a skill level + spots;
  viewers filter and "+ Add to my calendar" (with reminders) to RSVP. Verified
  live (create → RSVP with reminder → filter → leave) + RLS/RPC tested in a
  rolled-back transaction. 0085 fixes 0084's SELECT policy (row lookup by id
  failed for INSERT…RETURNING). The Community tab strip now sizes tabs to
  content on mobile so all 5 fit. Follow-ups: see "Invitations — follow-ups".
- ✅ Goals with progress bars on the calendar — v1, Day view (migration 0083):
  `activities.goal_target` + `goal_period` (week/month/total); a "Goal" field in
  the Add/Edit form; a thin `GoalBar` on each personal Day-view row filled by
  completed-count-in-period ÷ target (emerald + ✓ when met). See the "Goals with
  progress bars on the calendar" section for the remaining surfaces (Week/Month,
  value-based, tag color). Hard dep: apply 0083.
- ✅ Show streaks on the calendar (migration 0082): a per-user "Show streaks on
  the calendar" toggle (Settings → Streaks) annotates each personal Day-view row
  with its current streak value (🔥5w / 🔥2mo / Σ12 / "3 to go"), using the same
  scope/mode/goal the Grid uses. `profiles.streak_on_calendar` (default false);
  DayView fetches each shown activity's history (≤ today) + `computeStreakValue`
  only when ON (no cost otherwise) and stamps a pre-formatted label onto the
  pending DayInstances; `InstanceRow` renders an amber chip next to the name.
  `formatStreakDisplay` extracted to `lib/domain/streak.ts` so Grid + calendar
  share one formatter. Deploy-safe: the new column is read in its OWN tolerant
  query (not the onboarding-gating profile read), so pre-migration it reads as
  OFF rather than breaking the dashboard. FRIEND-VIEW PARITY DEFERRED (per the
  standing rule's escape hatch): showing a friend's streak on their shared
  calendar would need the friend's streak config + history (their data, not the
  viewer's setting) — flagged here rather than forced; revisit if wanted.
- ✅ Share daily completion total with friends (migration 0079): a per-friend
  "Share my daily total" toggle (in the Share modal) lets a friend see your #/#
  completed each day WITHOUT the activities themselves (individual activities
  still require per-activity sharing). `daily_total_shares` table +
  `get_friend_daily_totals` aggregate-only SECURITY DEFINER read; the friend
  profile page shows a "Daily total" section (today's N/M + a recent-days strip)
  when they've shared it. Reads degrade to empty/off if 0079 isn't applied.
- ✅ First-run intros + terms/disclaimers foundation (migration 0077):
  `user_acknowledgments` store + `getAcknowledgments`/`acknowledge`, agreement
  content in `lib/domain/agreements.ts`, and reusable `FirstRunPopup` +
  `TermsModal`. Wired into Coaches: tab intro, coach-conduct agreement gating
  Apply, client disclaimer gating engaging a coach. Community gating is a
  drop-in follow-up.
- ✅ Coaches marketplace — phase 3 (migration 0076): share your activities WITH
  a coach. The `activity_shares` INSERT policy now allows coaching pairs (like
  friends); "Your coaches" gets a Share button, and a coach reviews a client's
  shared routines via "View shared" (read-only calendar). This completes the
  Coaches marketplace (phases 1-5 done; only payments deferred).
- ✅ Coaches marketplace — phase 5 (migration 0075): reviews/ratings. A client
  who worked with a coach leaves a 1-5 star review (+ text); the directory shows
  the average + a "See reviews" list. Only phase 3 (share your own activities
  with a coach) remains of the Coaches plan.
- ✅ Coaches marketplace — phase 4 (migration 0074): the coach activity cache.
  Coaches keep a library of activity templates and send them to clients as
  offers; the client accepts → it materializes on their calendar. Templates:
  create/edit (shared ActivityFormFields) / duplicate / archive / send; clients
  get a "Plans from your coaches" inbox with Add-to-my-calendar / Decline. (Note:
  phase 3 "share your activities with a coach" is still pending.)
- ✅ Coaches marketplace — phase 2 (migration 0073): coach↔client chat.
  `coaching_relationships` + start/end + my-coaches/my-clients RPCs; the
  `messages` policy now permits coaching pairs (not just friends); "Message
  coach" on directory cards, "Your coaches"/"Your clients" lists, and a
  `/friends/coaches/[coachId]/chat` route reusing ChatThread. (Phase 1 apply→
  verify→directory verified live; phase-2 chat needs two accounts to verify.)
- ✅ Coaches marketplace — phase 1 (migration 0072): apply to be a coach →
  admin verify/reject → public "Find a Coach" directory (photo, bio, price/day
  or /week, rating). `profiles.is_admin` gates verification. Coaches tab now
  live (directory + apply form + admin queue); chat / activity sharing / coach
  template cache / reviews are later phases. (See "Coaches" plan section.)
- ✅ Community page layout phase 2 (migration 0071): leadership can add **Total
  View** and **Streaks** as their own show/hide/reorderable top-level community
  tabs. Non-disruptive (opt-in; default order + the Calendar tab's internal
  switcher unchanged). A dedicated tab renders the view with the switcher hidden.
- ✅ Link community aggregate activity → personal calendar (migration 0070):
  "+ Add to my calendar" on an aggregate activity creates a linked personal copy;
  completing/missing/reverting it on the personal calendar mirrors onto the
  member's group aggregate status (same date) via a SECURITY DEFINER trigger, so
  the group's N/M updates from one action. (See HIGH PRIORITY → aggregate
  completion → Stretch.)
- ✅ Fix ICS calendar feed (migration 0069): the calendar-sync UI +
  `profiles.ics_token` (0025) were live but `/api/calendar/<token>.ics` 404'd
  because the `get_instances_by_ics_token` RPC wasn't present in the live DB.
  0069 re-creates it (idempotent) + reloads the PostgREST schema cache. (ICS
  export + the 12h/24h time-format toggle were both already fully built — the
  backlog was just stale; entries updated.)
- ✅ Leadership-configurable community page layout — phase 1 (migration 0068):
  Settings → "Page layout" lets leadership show/hide/reorder the member tabs
  (Home / Calendar / Chat); the shell tab strip reads `communities.page_layout`
  instead of the hardcoded order. Settings stays leadership-only. (See the
  "Leadership-configurable community page display" entry for remaining phases.)
- ✅ Community activity auto-resolve toggle (migrations 0060/0066): the
  community create/edit form now exposes "Stays until marked" / "Auto-complete
  when past" (shared ActivityFormFields `showAutoResolve`). Past-due pending
  auto-resolve occurrences auto-complete via `auto_complete_community_past_due`
  instead of nagging. Verified live. (See HIGH PRIORITY item 2.)
- ✅ Community aggregate completion UI (migrations 0061/0062): the "Per-member
  (3/4)" completion type now has a full UI — Day list shows "N/M" + ✓/✗
  self-mark inline; Week/Month/Streaks taps open an AggregateModal (fraction +
  "I did this"/"I didn't", tap-to-clear). Collective activities keep the
  one-mark modal. Verified live. (See HIGH PRIORITY → aggregate completion.)
- ✅ Public (no-login) community calendar (migration 0067): a per-community
  "Public calendar page" toggle in Settings → Admittance (public communities
  only) exposes the community's own calendar at `/c/<id>`, read-only, with no
  login. Anon-safe `get_public_community_calendar` SECURITY DEFINER read (granted
  to anon + authenticated) returns activities/occurrences ONLY when
  `public_calendar=true AND visibility='public'`; member-only RLS untouched.
  Copy-link affordance next to the toggle. Verified live: anon fetch (no cookie)
  → 200 + renders read-only; nonexistent + private communities → 404.
- ✅ Multi-day events (migrations 0065/0066): a "Once" activity with an
  end_date later than its start is a multi-day event — materializes one
  occurrence per day across the span, defaults to Auto-Complete (comment-only;
  past days auto-complete), and renders as a grouped bar (name shown once,
  status-colored, squared inner corners) across Week + Month on personal,
  friend, and community surfaces. 3-way completion mode (Mark/Auto/Both) on
  the personal forms; community uses collective/aggregate (mode toggle hidden).
  Verified live.
- ✅ Remove the redundant "← Mission" back links from the bottom-nav tab
  pages (Community shell, Levels, Adventures, Settings index) — the global
  BottomNav's Schedule tab already returns to the calendar. Kept the
  intra-Settings "← Settings" links and the Notifications back link (those
  aren't bottom-nav destinations).

## Multi-day events — follow-ups

- **Seamless span bars.** ✅ DONE for **Month** (personal + community via
  MonthSection/MonthBannerPill — gap-x-0 + drop `w-full` so the pill stretches
  and −mx reaches the cell edge) and ✅ **Week** (personal WeekView + friend/
  community WeekGrid — an **overlay lane**: a second grid-cols-7/gap grid above
  the cells where each span is ONE grid item spanning its columns + their gaps,
  greedy lane stacking, cells reserve lane space, squared where it continues
  past a week edge). ✅ The friend MonthGrid has the same per-week-row overlay too.
- ✅ **Add-form schedule preview** DONE: a "Once" with a later end date now
  previews one occurrence per day across the span (mirrors createActivity).
  (Old note:) The standalone /new form's "Schedule preview" showed a multi-day
  event as "1 occurrence" on the start day — it previews the
  single rhythm, not the materialized span. Make the preview expand a multi-day
  single to its per-day span so the count/preview matches what's created.
- **Status coloring vs one bar.** Past days of a multi-day event auto-complete
  (grey) while today/future stay pending (accent), so a spanning event shows a
  two-tone bar. That's informative (progress) but if a single uniform bar is
  preferred, derive the bar color from the activity, not per-occurrence status.

## Calendar unification (in progress)

Goal (per user): personal, friend, and community calendars share ONE base
(rendering + data shape); each surface layers its own permissions/functions
on top; the security boundary stays in the DB (RLS + SECURITY DEFINER RPCs)
and data is fetched server-side per view (best for privacy + performance).
- ✅ Foundation: `lib/domain/calendar-view.ts` — canonical
  CalendarActivityView / CalendarOccurrenceView / CalendarCapabilities.
- ✅ Week: shared `app/_components/week-banner.tsx` (WeekBannerPill) now
  used by BOTH the personal dashboard Week (page.tsx) and the friend/
  community Week (FriendCalendar). Note: personal Week now shows missed
  occurrences in red (was dark) — intentional consistency.
- ✅ Month: cell pill already shared (MonthCell / MonthBannerPill) across
  personal MonthList + friend/community MonthGrid.
- ✅ Year: unified on the RICH mini-month design (per user). Shared
  `app/_components/year-mini-months.tsx` (YearMiniMonths) now renders the
  personal Year (YearList, monthHref → /?view=month) AND the friend/
  community Year (FriendCalendar YearGrid, onMonthClick → Month sub-view).
  Community loads full-year per-day counts via `getCommunityYearCounts`
  (FriendCalendar's optional `loadYearCounts` prop); the friend view falls
  back to computing from its loaded instance window (data-limited — a
  friend full-year loader is a later nicety). Old density-heatmap Year
  deleted. Verified live: personal + community Year render the shared grid.
- ✅ Day: unified. Added an additive `collective` mode to InstanceRow (and
  threaded DayList → DaySection → InstanceRow + TimelineDayBody, plus
  FriendCalendar). Presence of `collective` handlers switches a row to
  inline binary Complete/Missed wired to setCommunityInstanceStatus; the
  personal path (default) and friend read-only path are untouched. The
  community Day now has inline Complete/Missed (verified live: completing
  Fri moved it to Completed/Missed (1); Sat stayed pending). Exported
  `CollectiveHandlers` from instance-row as the shared type.
  - Note: community completion goes through a server action, so Next.js
    auto-revalidates the community page — the completed occurrence moves
    into the Completed/Missed dropdown immediately (better than mark-in-
    place-only).
  - ✅ FIXED: the day/month/year pre-hydration scroll `<script>` caused a
    hydration mismatch on every cold load (server rendered a <script> child,
    the client rendered none) — React threw "Hydration failed… regenerated on
    the client" and rebuilt the tree client-side (which also re-rendered the
    layout's head script → "Encountered a script tag"). Now the wrapper div
    carries the script as raw `dangerouslySetInnerHTML` on BOTH sides:
    identical markup, the browser still runs it while parsing the SSR HTML,
    and innerHTML scripts never execute on client renders. Verified in a clean
    tab: no hydration/script errors; Day lands on today, Month on the current
    month, Year on the current year.

## HIGH PRIORITY (asked for, near-term)

### Activity completion-type options

Two new axes for how an activity's completion behaves. Applies to
community-owned activities first; the second also belongs on the personal
calendar.

1. **Community aggregate completion.** ✅ DONE (migrations 0061/0062). A
   community activity's completion type is pickable in the create/edit form
   ("Shared (one mark)" vs "Per-member (3/4)"). Per-(occurrence, member)
   status lives in `community_owned_instance_members`; a member marks THEIR
   OWN via `set_community_member_status` ('completed' | 'missed' | 'none' to
   clear), and `get_community_aggregate_status` returns {marked, total,
   myStatus} per occurrence (loaded into the bundle's `aggregateByInstance`,
   denominator = current member count). UI: the Day list renders the fraction
   "N/M" inline with ✓ / ✗ self-mark buttons (InstanceRow aggregate branch);
   tapping an aggregate occurrence in Week / Month / Streaks opens an
   `AggregateModal` (fraction + "I did this" / "I didn't do this", tap-active-
   to-clear) instead of the collective Mark-complete/missed modal. Collective
   activities are unchanged. Verified live: 0/1 → ✓ → 1/1 → clear → 0/1, and
   collective rows still show Complete/Missed.
   - **Stretch — ✅ DONE (migration 0070).** Chose the auto-create-a-linked-
     copy approach: `activities.linked_community_activity_id` back-references the
     community aggregate activity. `linkCommunityAggregateActivity` adds it to
     the member's own calendar (copies name/rhythm/times/dates/tags, materializes
     matching-dated instances); `unlinkCommunityAggregateActivity` archives the
     copy. A SECURITY DEFINER trigger `propagate_linked_aggregate` on
     activity_instances status changes mirrors the owner's completed/missed/
     reverted status onto their `community_owned_instance_members` row for the
     same-dated community occurrence (one-way personal→community; zero latency on
     the completion path). The AggregateModal has "+ Add to my calendar" /
     "✓ On your calendar — remove"; the bundle carries `linkedAggregateIds`.
     Reachable from every view: tapping an aggregate row's body in the Day list
     ALSO opens the AggregateModal (verified), so linking works from Day as well
     as Week/Month/Streaks. Verified live end-to-end: linked Team Pushups →
     completed today on the personal calendar → the community aggregate for that
     day bumped 0/1 → 1/1 via the trigger. STILL TODO (optional): reverse sync
     (community mark → personal) if wanted.

2. **Stays-until-marked vs. auto-drop-when-past.** ✅ DONE for the PERSONAL
   calendar (migration 0059: `activities.auto_resolve`). Toggle in both
   Add-Activity forms (standalone + day-list modal/edit), persisted in
   create/draft/edit. Behavior: `visibleOnDay()` drops a past-due pending
   auto_resolve occurrence from the day list, and `fetchIncompleteInfo()` +
   the /notifications reminders query exclude them (no unlabeled nag).
   Grid now honors it too — a past-due auto_resolve cell renders blank
   ("not-scheduled") instead of overdue, and doesn't count toward
   unlabeled. ✅ DONE for COMMUNITY-OWNED activities too (migrations
   0060/0066): the create/edit ActivityFormModal now shows a 2-way
   "Stays until marked" / "Auto-complete when past" toggle
   (`showAutoResolve` on the shared ActivityFormFields; it reuses the
   completion-mode state so the hidden `autoResolve` input + the multi-day
   auto default still work). autoResolve threads
   community_owned_activities → SharedActivity → DayInstance, and
   `auto_complete_community_past_due` (0066, called on bundle load)
   auto-completes past-due pending auto_resolve occurrences so they resolve
   instead of nagging. Verified live: create with Auto selected → edit
   shows it selected. Original spec below:
   - *Stays until marked* (today's behavior) — an unmarked past occurrence
     becomes overdue/unlabeled and waits for a verdict.
   - *Auto-drop when its date/time passes* — the occurrence just
     disappears once past, no Complete/Missed needed. Lets someone drop a
     bunch of meetings on the calendar for scheduling only, without the
     nag to mark each one.
   Check whether the personal calendar already has an equivalent (the
   rollover setting is related but NOT the same — rollover is about what
   happens WHEN missed, not about skipping the verdict entirely). If it
   doesn't exist on the individual calendar, add it there too — it's
   generally useful. Likely a new `activities` column (e.g.
   `auto_resolve` / `requires_verdict`) honored by the day-list + the
   "incomplete/unlabeled" logic + backfill.

## Pending features (asked for, deferred on purpose)

### Communities (Groups / Clubs / Guilds)

Asked for. Three community types live inside the Friends surface as
sibling sub-tabs (Friends / Groups / Clubs / Guilds), mirroring the
Schedule surface's Calendar / Streaks / Total pattern. The
scaffolding — sub-tab strip + empty per-type pages — is already in
place (see `app/friends/_friends-tabs.tsx`, `groups/page.tsx`,
`clubs/page.tsx`, `guilds/page.tsx`). This entry captures everything
those placeholders will eventually grow into.

**A user can belong to MANY of each type.** Each tab is a multi-
community shell: dropdown at the top to pick which one you're viewing,
+ New button to create one, and the body renders that community's
overall page / calendar / leadership settings.

**Schema shape — one shared `communities` table.**
```
communities (
  id uuid PK,
  kind text NOT NULL,           -- 'group' | 'club' | 'guild'
  name text NOT NULL,
  handle text UNIQUE,           -- for group's "special search"
  description text,
  visibility text NOT NULL,     -- 'private' | 'public'
  join_policy text NOT NULL,    -- 'open' | 'application' | 'invite'
                                --   groups default 'invite',
                                --   clubs configurable,
                                --   guilds configurable.
  outsider_visibility jsonb,    -- clubs: what non-members see
                                --   { showMembers, showActivities, ... }
  created_by uuid FK auth.users,
  created_at timestamptz,
  updated_at timestamptz
)

community_members (
  community_id uuid FK,
  user_id uuid FK auth.users,
  role text NOT NULL,           -- 'leader' | 'co_leader' | 'rank_<id>' | 'member'
  joined_at timestamptz,
  PRIMARY KEY (community_id, user_id)
)

community_ranks (
  id uuid PK,
  community_id uuid FK,
  name text NOT NULL,           -- e.g. "officer", "moderator"
  sort_order int,
  permissions jsonb NOT NULL    -- bitmap-ish:
                                -- { can_invite, can_approve_requests,
                                --   can_add_activities, can_edit_settings,
                                --   can_promote, can_demote, can_kick }
)

community_join_requests (
  id uuid PK,
  community_id uuid FK,
  user_id uuid FK,
  note text,
  status text,                  -- 'pending' | 'approved' | 'declined'
  handled_by uuid FK auth.users,
  created_at timestamptz
)

community_activities (
  community_id uuid FK,
  activity_id uuid FK activities,
  added_by uuid FK,
  added_at timestamptz,
  PRIMARY KEY (community_id, activity_id)
)

community_auto_add_prefs (
  community_id uuid FK,
  user_id uuid FK,
  auto_add boolean,
  PRIMARY KEY (community_id, user_id)
)
```

**Per-type behavior (all one table + policies):**

- **Groups** — `visibility='private'`, `join_policy='invite'` by
  default. Discovery is by exact `handle` or invite link only; the
  search endpoint filters `visibility='public'` out. Joining is
  request-then-approve or direct invite.
- **Clubs** — `visibility='public'`. Leadership sets
  `outsider_visibility` (name only / member count / full feed) and
  picks `join_policy` between open / application / invite. Public
  search endpoint returns clubs; filters exist for tag / activity /
  size.
- **Guilds** — like clubs but with skill/adventure progression baked
  in. Add two more tables when guilds ship:
  ```
  guild_tracks (id, community_id, name, kind='skill'|'adventure', tiers jsonb)
  guild_progress (guild_id, user_id, track_id, tier, updated_at)
  ```
  Guild activities pair to tiers; completions can advance a member on
  a track. Mentor pairing: `guild_mentors (guild_id, user_id)` + a
  `mentor_requests` table for newcomer-→-mentor asks.
- Guilds also feed the **Levels tab** — a member's overall Levels
  view aggregates skill progress across every guild they're in.

**UI per tab (same shape for all three, differs in policy widgets):**

- **Dropdown** at the top listing communities the user belongs to,
  most-recent-visited first. Empty state = "You're not in any {kind}
  yet — join one or create one."
- **+ New modal** — name, description, visibility (fixed for groups),
  join policy, initial rank names (auto-generates a "member" rank +
  a "leader" rank on the creator).
- **Overall page** for the selected community: members list,
  activity feed (each member's completions of the community's
  shared activities), rhythms shared into the community.
- **Calendar view** — the community's shared activities laid out in
  Calendar style (Day / Week / Month, same components as personal
  Calendar). Two toggles per activity: **Add to my calendar** (one-
  off insert into the member's activities via a copy-from-shared
  path — the CopyShareModal already exists) and **Auto-add new
  activities** (a `community_auto_add_prefs` row per (community,
  user) — when a leadership add-activity mutation runs, fan out
  copies to everyone who has auto-add=true).
- **Leadership settings** — visible to leader + anyone whose rank
  carries `can_edit_settings`. Ranks table: add rank, name it, tick
  the per-permission checkboxes, save. Members list with a
  per-member "promote / demote" rank picker for anyone whose rank
  carries `can_promote`. Kick / ban with `can_kick`.
- **Discovery** — public search page (clubs / guilds only; groups
  are handle-only) with tag + size filters. Application flow:
  applicant writes a note; leadership sees a pending list; approve
  writes a `community_members` row, decline notifies the applicant.

**RLS + SECURITY DEFINER surface:**
- Read a community's basic row: anyone if `visibility='public'`;
  members-only if `visibility='private'`.
- Read `community_members`: gated by `outsider_visibility.showMembers`
  for non-members of public clubs, always OK for members.
- Read `community_activities`: same gating pattern.
- Mutations (insert/update/delete on activities, ranks, member
  roles) go through a SECURITY DEFINER RPC that checks
  `has_permission(auth.uid(), community_id, 'can_add_activities')`
  etc.
- Join requests: any authenticated user can INSERT a request into a
  public / handle-discovered community; only permitted members can
  UPDATE the status.

**Notifications integration:**
- New join request → notifies members with `can_approve_requests`
  (Notifications page + BottomNav badge).
- Approved / declined → notifies the requester.
- Invite → notifies the invitee.
- New auto-added activity → optional per-user notification
  (respect the auto_add pref — the whole point is it's silent).

**Phasing (biggest → smallest):**
1. **Schema + RLS** — all tables above, plus the SECURITY DEFINER
   permission helpers. Ship as a single migration once designed. ✅ DONE
   (migration 0031).
2. **Groups end-to-end** — dropdown, create modal, overall page,
   members, basic invite/request. No calendar or auto-add yet. ✅ DONE
   (shared `CommunityTab` across all three types).
3. **Calendar + auto-add** — shared component so all three types
   inherit it. Base = the full personal-style calendar; a leadership
   `calendar_display` setting ('full' | 'light') trims what members
   see. Base now defaults to 'full' (migration 0046). ✅ DONE — calendar
   UI (reuses FriendCalendar), leadership controls, and the auto-add
   fan-out (migration 0047: leadership add → copy into opted-in members'
   schedules) all shipped.
4. **Community Settings** — a per-community Settings AREA (expandable),
   not a single screen. First sections: **Leadership** (ranks,
   per-permission checkboxes, member role picker), **Admittance** (join
   policy / approvals), and **Chat** (enable the chat + who-can-speak).
   `community_ranks` table already exists (0031); needs UI + permission
   RPCs. ✅ DONE — Settings section (migration 0041) with member role
   management, admittance (join policy / visibility), show-members
   toggle, and chat settings. Custom per-rank permissions now shipped
   too (migration 0051): a `has_community_permission` resolver gates every
   operational RPC (invite / approve / add-remove activity / kick /
   promote), a Ranks editor in Settings creates ranks with a
   per-permission bitmap, and members can be assigned a `rank:<id>` via
   the role picker. Leadership (leader/co_leader) still resolves to all
   permissions; the role picker guards against non-leaders granting
   leadership. Each Settings section is now gated on its specific
   permission, and the Settings tab shows for anyone with any management
   permission.
5. **Clubs discovery** — public search, application flow,
   outsider_visibility widget. ✅ DONE — public search
   (searchPublicCommunities) + handle lookup (findCommunityByHandle,
   migration 0042) + request-to-join note flow via DiscoverModal. The
   `outsider_visibility` widget shipped too (migration 0054): leadership
   toggles "Preview members" / "Preview activities" in Settings →
   Admittance (public communities only), and the DiscoverModal has a
   per-result Preview panel showing member count always + roster/activities
   when permitted, via the get_community_preview SECURITY DEFINER read.
6. **Invites + notifications** — invite people directly (not just
   request-to-join); notify members of join requests / approvals / new
   auto-added activities. ✅ DONE — direct invites by username or friend-
   search dropdown (migration 0048), leadership sees pending sent invites
   with cancel + incoming join requests on /notifications (migration
   0049), and requesters get approved/declined outcome notices (migration
   0050). All counted in the nav badge. Auto-add notifications shipped too
   (migration 0055): an opt-in "Notify me when they're added" toggle
   (shown next to Auto-add), a community_auto_add_events feed that the
   add-activity fan-out writes to for opted-in members, and a dismissible
   "Added to your calendar" section on /notifications + badge count.
7. **Community chat** — per-community group chat with filterable system
   notices for community changes. Gated by the Chat settings from
   phase 4. See "Community chat" below. ✅ DONE (migrations 0043/0044) —
   community_messages + post/read RPCs, system notices for
   add/remove-activity, join/leave/kick, role change; "Hide updates"
   filter in the chat header.
8. **Guild tracks** — the guild-specific progression + Levels feed.
   DEFERRED (per user: "not ready for a bit").

Meaningful build — pick up one phase per session, don't try to land
it all at once.

**Community-owned calendars (in progress).** Per user: each community
should be a first-class calendar owner — its OWN activities + occurrences
and its own Day/Week/Month/Year view, "just like each individual person
has." Decisions locked in: **collective/shared completion** (any member
marks an occurrence done for the whole community — one shared status per
occurrence) and **ranks-gated management** (adding/editing gated by
`can_add_activities`; completing open to any member).
- ✅ Phase 1 (migration 0056): dedicated `community_owned_activities` +
  `community_owned_instances` tables (SEPARATE from personal
  activities/activity_instances so the core calendar is untouched),
  SECURITY DEFINER RPCs (create / insert-instances / set-status /
  archive), TS materialization via `generateInstances` + a per-view
  backfill, and a new `CommunityOwnedCalendar` on the community Calendar
  tab: FriendCalendar (Day/Week/Month/Year) over the community's own
  activities, an "+ Add activity" create modal, and a collective
  Complete/Missed/Reset modal on tap. The old "shared by members"
  copy/auto-add list now sits BELOW as a secondary section (its duplicate
  calendar render was removed; the light/full `calendar_display` setting
  is now unused — candidate for removal).
- ✅ Phase 2 (later same effort): the member-share/copy/auto-add UI was
  REMOVED from the Calendar tab per user ("remove the function to add
  your own activities") — CommunityActivitiesSection deleted, bundle
  trimmed to owned-only. The community Calendar tab now also has a
  **Calendar / Grid** switcher: Calendar = FriendCalendar
  (Day/Week/Month/Year), Grid = FriendGrid (Week/Month/Total/Custom +
  tag filter), both reusing the dashboard components read-only over the
  community's OWN activities. Grid cells + calendar occurrences both open
  the collective Complete/Missed/Reset modal. The share/copy/auto-add
  server actions + tables still exist but are no longer surfaced (auto-add
  notifications are now vestigial — nothing triggers them).
- ✅ Phase 3 (edit + archive): `update_community_activity` (migration 0057
  — updates the row + clears future PENDING occurrences, caller
  re-materializes) + `updateCommunityCalendarActivity`; the create modal
  is now a create/edit `ActivityFormModal` (prefilled from the existing
  activity); a leadership-only "Manage activities" list under the calendar
  with Edit + Archive (archive reuses `archiveCommunityCalendarActivity`).
- ✅ Phase 3b (archived view): migration 0058 adds
  restore_community_activity + delete_community_activity (both
  can_add_activities-gated; delete cascades occurrences). The bundle now
  carries archivedActivities; the "Manage activities" list has a
  "Show archived (N)" toggle with Restore + permanent Delete (confirm)
  per archived activity — mirrors the personal "delete only from
  Archived" rule.
- ✅ Phase 3c (richer form): the community create/edit ActivityFormModal
  now matches the personal Add-Activity form's mainstream fields —
  rhythm labels (Once / Daily / Days per Week / Every N Days / Target
  Count), per-slot **end times** (scheduled_end_times), multi-time Daily →
  frequency conversion, and a real **tag picker** (palette chips from the
  community's tag map + free-text add) replacing the comma field. Priority
  is intentionally omitted (removed product-wide). Pinned / Streaks-toggle
  / Rollover / Reminders were intentionally SKIPPED — they don't map to a
  community (no Total view for pinned, no rollover behavior on collective
  instances, reminders unbuilt). "Pick Dates" (selection) also skipped.
- STILL TODO: inline completion in the Day list (currently tap-opens-modal,
  not inline Complete/Missed buttons like the dashboard) — NEXT; Year-view
  name banners. ✅ per-viewer streak/stats in the community Grid DONE: the bundle
  now carries `viewerStreak` (the viewer's global streak mode/goal/stats prefs),
  threaded into the community Streaks FriendGrid so it computes streaks over the
  community's collective completion history (was streakMode "none"). Also decide
  whether to fully delete the now-dead member-share/copy/auto-add backend.
- ✅ The community Calendar tab now has the full personal-style view
  switcher: **Total View / Calendar / Streaks** (Streaks = the grid; renamed
  from "Grid" to match the personal terminology). Total reuses the friend
  `TotalReadOnly` in a trimmed read-only mode (no Copy / Reminders, cards
  non-clickable — the community has no rhythm-level detail modal), fed the
  community's own + archived activities so the Status/Tag/Rhythm grouping and
  All/Active/Archived filter work.

**Standard pages for now (2026-12-25, per user).** Every group / club has the same
tabs (Home, Calendar, Invitations, Chat, + Settings for managers) and the same Home:
this week together, next up (`CommunityOverview`), leaders' own text / pictures,
members. Every Community tab has the same title + bell header (`CommunityShell`).
Find lists public clubs right away. Saved `page_layout`s and home "upcoming /
members" widgets are kept in the database but ignored; the layout editor is in git
history for when personalization returns.

**Leadership-configurable community page display (asked for).**
✅ PHASE 1 DONE (migration 0068): leadership can show/hide/reorder the
member-facing sub-tabs (Home / Calendar / Chat) via Settings → "Page layout".
Stored as `communities.page_layout jsonb` (ordered array of tab keys; NULL =
default home→calendar→chat). `set_community_page_layout` (can_edit_settings,
validates known keys / no dupes / ≥1) + `setCommunityPageLayout`; the shell's
tab strip now reads `detail.pageLayout` (normalized via `normalizePageLayout`,
`MEMBER_TABS`/`DEFAULT_PAGE_LAYOUT`) instead of the hardcoded order, and the
selected view clamps to an available tab. Settings stays leadership-only and
is NOT part of the config.
- ✅ PHASE 2 (Total/Streaks tabs) DONE (migration 0071): "total" and "streaks"
  are now valid member tabs leadership can show/hide/reorder. Non-disruptive —
  DEFAULT_PAGE_LAYOUT is unchanged (home/calendar/chat), so Total/Streaks are
  opt-in; the Calendar tab keeps its own Total/Calendar/Streaks switcher. When a
  community adds a Total or Streaks top-level tab, it renders
  `CommunityOwnedCalendar` with a `forcedView` ("total"/"grid") and the internal
  switcher hidden. `set_community_page_layout`'s allowed keys expanded to
  include total/streaks (0071).
- STILL TODO: members + activity-feed as configurable sections; per-section
  **outsider vs member** visibility (ties into `outsider_visibility` 0054); and
  letting the public `/c/<id>` page and the Discover preview honor the layout.

**Public (no-login) community calendar sharing.** ✅ DONE (migration 0067) —
see "Recently done". Possible follow-ups: expose it at the community's
`/c/<handle>` (not just `/c/<id>`); add Week/Month/Year + Grid parity checks on
the public page; and decide whether the global app chrome (bottom nav) should be
hidden on `/c/[id]` for logged-out visitors (per user: keep it for now).

**Community chat (phase 7).** Every community gets a group chat, distinct
from the 1:1 friend DMs (`messages` table + `ChatThread`). Reuse that
machinery where practical.
- **Schema:** a `community_messages` table (id, community_id, sender_id
  NULLABLE for system posts, kind text `'message' | 'system'`,
  system_event jsonb for structured change data, body text, created_at).
  RLS: members read (via `is_community_member`); INSERT gated by a
  SECURITY DEFINER RPC that checks the community's who-can-speak setting
  + the caller's role.
- **System notices:** community changes auto-post a `kind='system'`
  message — activity added/removed, member joined/left/kicked, rank or
  permission change, settings change, name/description edit. Emit these
  from the existing mutation RPCs/actions as each lands (e.g.
  `add_community_activity` already exists — hook it when chat ships).
  Render like the existing `is_help_request` / `is_share_notification`
  message kinds (full-width panel, not a normal bubble).
- **Filter:** a toggle in the chat header to hide/show system notices
  (default show; "Only messages" hides them). Client-side filter over
  the fetched list.
- **Settings (phase 4 → Chat section):** `communities.chat_enabled`
  bool + `communities.chat_who_can_speak` text
  (`'everyone' | 'leadership' | 'ranked'`). Non-speakers see the chat
  read-only. Disabling chat hides the surface.
- **Notifications:** new messages can notify members (respect a future
  per-user mute) — ties into phase 6.

### Coaches (professional coaching marketplace)

Asked for. A paid professional-coaching marketplace living on the Coaches
sub-tab of the Community surface. To be listed, a user applies and is verified
by a platform admin (for now, just the owner). Members browse "Find a Coach",
chat with current/past coaches, and share specific activities with them.
Coaches keep a reusable "cache" of activity templates they can mass-send to
clients (who accept, then execute), with easy per-client tweaks.

**Phasing:**
1. **Profiles + apply/verify + directory.** ✅ DONE (migration 0072).
   `profiles.is_admin`; `coach_profiles` (bio, photo_url, price_amount,
   price_unit day|week, status pending|verified|rejected); `coach_reviews`
   (rating 1-5 + body; write UI later). RPCs: `apply_as_coach`,
   `set_coach_status` (admin), `get_coach_directory` (verified, public),
   `get_pending_coach_applications` (admin), + `getMyCoachProfile`/
   `isCurrentUserAdmin`. Coaches tab (`app/friends/coaches/`): "Find a Coach"
   directory (photo/bio/price/rating), apply/edit form with status badge, and
   an admin verify/reject queue. NOTE: admin is gated on `profiles.is_admin` —
   set yourself admin once:
   `UPDATE public.profiles SET is_admin = true WHERE id = '<your-user-id>';`
   ✅ Coach applications now ALSO surface on /notifications + the nav badge for
   admins (CoachApplicationsNotifications + getPendingCoachApplications added to
   notifications page + NotificationsBadge; the RPC returns [] for non-admins so
   it's a no-op for everyone else).
2. **Coach↔client chat.** ✅ DONE (migration 0073). `coaching_relationships`
   (coach_user_id, client_user_id, status active|ended) + `start_coaching` /
   `end_coaching` / `get_my_coaches` / `get_my_clients` /
   `get_coaching_counterparty` RPCs. The `messages` INSERT policy now allows a
   pair joined by EITHER an accepted friendship OR an active coaching
   relationship, so coach↔client DMs work without friendship. UI: "Message
   coach" on each directory card (engages, idempotent, then opens the chat),
   "Your coaches" + "Your clients" lists (Chat / End), and a dedicated
   `/friends/coaches/[coachId]/chat` route reusing the shared ChatThread. NOTE:
   full live verification needs two accounts (a verified coach + a client),
   since `start_coaching` requires a verified coach and you can't coach
   yourself.
3. **Share activities with a coach.** ✅ DONE (migration 0076). The
   `activity_shares` INSERT policy now permits a pair joined by a friendship OR
   an active coaching relationship, so a client shares activities with their
   coach via the existing `shareActivity` flow. UI: the shared `ShareRhythmsButton`
   on each coach in "Your coaches"; the coach reviews a client's shared routines
   via a "View shared" link → `/friends/coaches/[coachId]/shared` (read-only
   FriendCalendar over `getSharedByUser`, which filters get_shared_with_me /
   get_shared_instances_with_me to that owner). Reads were already
   relationship-agnostic.
4. **Coach activity cache (templates) + send-to-client.** ✅ DONE (migration
   0074). `coach_activity_templates` (coach-owned library: name, notes, rhythm,
   times, tags) + `coach_activity_offers` (a snapshot sent to a client, status
   pending/accepted/declined, with a start_date). Offer INSERT is RLS-gated to
   the coach of an ACTIVE coaching relationship; the client updates status.
   `get_my_coach_offers` RPC for the client's inbox. Actions in coaches.ts:
   template CRUD (create/update via the shared ActivityFormFields +
   `parseActivityTemplateForm` in lib/domain), archive, **duplicate** (for
   per-client tweaks), `sendCoachOffer`, `acceptCoachOffer` (materializes a
   personal activity on the client's calendar via generateInstances) /
   `declineCoachOffer`. UI (coach-plans.tsx): "Your coaching plans" library
   (New/Edit/Duplicate/Archive/Send) for coaches, and "Plans from your coaches"
   (Add to my calendar / Decline) for clients. NOTE: full live test needs a
   verified coach + an active client (two accounts).
5. **Reviews/ratings.** ✅ DONE (migration 0075). `submit_coach_review` (upsert;
   requires a coaching relationship, can't self-review), `get_coach_reviews`
   (public), `get_my_coach_review` (prefill). UI: a "Review" button on each coach
   in "Your coaches" (star picker + text, prefilled), and a "See reviews (N)"
   expander on directory cards (avg + count already shown from 0072).
6. **Payments.** Out of scope initially; price is display-only in phase 1.
   Booking/billing is a later, separate concern.

Phases 1-5 are all shipped — the Coaches marketplace is feature-complete except
phase 6 (payments), which is intentionally deferred.

**Plans rework (migration 0081) — ✅ plans are now multi-activity.** A "plan" is
no longer a single activity template; it's a titled plan with a description and
MULTIPLE activities, each its own page. `coach_plans` (title, description,
visibility private|public) + `coach_plan_activities` (ordered activity rows) +
`coach_plan_offers` / `coach_plan_offer_activities` (a sent plan snapshot). The
coach's "Your coaching plans" list (on the coach profile page) links each plan to
`/friends/coaches/plans/[planId]`, which shows the explanation up top + the
activities below, with add/edit/remove (shared ActivityFormFields) and "Send to
client" (snapshots all activities). Accepting a plan offer materializes EVERY
activity on the client's calendar. The old single-activity template tables
(0074) are left in place but unused. `visibility` is seeded for the richer-
profile work (public/free plan previews) — only private is honored for now.
(Per-client access + the profile plans section are done — see "Richer coach
profiles".)

### First-run page intros + terms/disclaimers (asked for)

✅ FOUNDATION + COACHES DONE (migration 0077). A single `user_acknowledgments`
table (user_id, ack_key, version) backs both, read via `getAcknowledgments` and
written via `acknowledge`. `lib/domain/agreements.ts` holds each intro/terms
(stable key + required version + copy) and a `needsAck(acks, agreement)` helper;
`app/_components/agreement-prompts.tsx` has `FirstRunPopup` (dismissible intro)
and `TermsModal` (blocking accept). Wired into Coaches: a first-run intro on the
tab, a coach-conduct agreement gating "Apply to be a coach" (first time), and a
client disclaimer gating engaging a coach (first time). ✅ Community CREATE and
JOIN now gated too: a `COMMUNITY_CONDUCT_TERMS` agreement blocks the "+ New"
flow (CommunityTab) and the Discover "Join/Request" flow (DiscoverModal) on
first use — accepting once covers both (`acks` threaded from the groups/clubs
pages). ✅ Leadership gate DONE: anyone with management permissions who hasn't
accepted the community guidelines (e.g. promoted after joining by direct invite,
or a leader from before the terms existed) must accept them the first time they
open a community's Settings tab; Cancel returns them to the first tab. Reuses
COMMUNITY_CONDUCT_TERMS (it already covers leadership tools). ✅ "Replay intros"
already shipped (Settings → Appearance, `resetSeenIntros`). Original notes:

Two related needs:
- **First-time pop-ups per page/tab.** When a user opens a page/tab for the
  first time, show a brief intro popup explaining what it is / how to use it.
  Needs a per-user record of which intros have been seen (e.g.
  `profiles.seen_intros text[]` or a `user_seen_intros` table keyed by a stable
  intro id), a reusable `<FirstRunPopup introId=...>` that checks+marks seen,
  and copy per surface. Dismissible; "don't show again" is implicit (seen =
  dismissed). Consider a Settings toggle to replay intros.
- **Terms of agreement + disclaimers.** For Coaches and most Community
  features, gate first use behind an accept-the-terms step (so people can't
  abuse leadership/coach positions without acknowledging rules + liability
  disclaimers). Needs versioned terms (a `terms` doc + `user_terms_acceptance`
  (user_id, terms_key, version, accepted_at)) and a blocking modal on first
  entry to that surface (Coaches apply, creating/joining a community, becoming
  leadership, etc.) that records acceptance. Re-prompt when the version bumps.
  Coaches specifically: a coach must accept a coaching-conduct agreement before
  applying; clients see a disclaimer (coaching is not professional/medical
  advice unless stated) before engaging. Contained phase; build after the core
  Coaches phases.

### AI-assistant pairing

Asked for. Allow the user to pair Mission with an AI assistant (Claude
or similar) that would:

- Ingest the user's goals + current rhythms and **create activities
  for them** (drafts they approve before commit — never silent writes).
- **Check in** on schedules and past-due items; nudge in-app + optional
  push/email.
- **Coach** based on completion patterns — surface which rhythms are
  slipping, suggest cadence adjustments, celebrate streaks.
- Optionally act as a chat participant on shared activities (behave
  like a friend for the "ask for help" flow).

Design notes for whenever this ships:
- Add an "Assistants" tab on /settings with an opt-in toggle + scope
  picker (read-only insights, or write-new-activity, or full agent
  access). Default OFF; agent scopes are least-privilege.
- Store the assistant identity (name, avatar, provider) on a new
  `profiles.assistant_*` set of columns OR a dedicated
  `assistants` table if we support multiple.
- All AI-created rows carry a `created_by_assistant boolean` audit
  flag so the user can filter/undo.
- The provider integration is a separate concern — pick a single
  vendor at build time (Anthropic first-party is the obvious pick),
  but keep the surface `sendToAssistant(prompt) -> response` so
  swapping is easy.

Meaningful build — not a one-off. Pick up as a contained phase.

### Multi-time reminders verification

Asked for. After the multi-time refactor (every rhythm can now have
multiple `scheduled_times[]`), verify that **reminders fire for
each time of day**, not just the first one. The reminders table
+ delivery pipeline isn't built yet (Phase 2c+), but when it ships,
the per-time fan-out has to be in the reminder-schedule generator,
not the activity model. Easy to forget — leaving this here as a
specific check item.

### Settings page — additions

/settings was restructured into per-section sub-pages (Account /
Timezone / Appearance / Data + sign-out at bottom of the index).
Future additions:

- **2FA enrollment** — Supabase exposes MFA APIs (`auth.mfa.enroll
  / challenge / verify`) but the enrollment flow + recovery-code
  display need their own UI. Listed as a stub on /settings/account.
- ✅ **Current password** is asked before changing the email or password
  (`lib/supabase/check-password.ts`). STILL TODO: "forgot password" (needs an email
  sender set up in Supabase first).
- **12h vs 24h time format toggle** — see item below.
- **Default activity visibility / notification preferences** —
  later, after reminders ship.

### Alternate Grid-view visualizations

Today the Grid view renders activity history as colored cells (a
heatmap). The user wants additional visualization options so the
same data can be looked at multiple ways. Picker would live in the
grid's sub-tabs or a per-view dropdown.

- ✅ **Chain** DONE — "Chain" toggle on Month / Total / Custom grids (personal,
  friend, community; per browser). Original idea: for each activity, draw the days as connected links of
  a chain going day to day. A missed day is a visible **break** in
  the chain (the link before/after is rendered jagged or with a gap).
  Reinforces the "don't break the chain" mental model viscerally.
- **River with dams** — each activity is a flowing river. Days
  completed are smooth water; missed days are **dam** icons that
  block flow. Visually communicates lost momentum.
- **Sparkline / line graph** — for activities with quantitative
  metrics (when those land), plot the value over time, not just
  presence/absence.
- **Calendar-overlay** — instead of per-activity rows, render a
  single calendar with stacked color dots per day (one dot per
  completed activity that day).

All variants would read from the same underlying
`activity_instances` data — purely rendering changes. Probably
keep the current Heatmap as the default and add `?viz=chain` /
`?viz=river` URL params (the sub-tab pattern already in place).

### Time format toggle (12h vs 24h) ✅ DONE
Shipped: `profiles.time_format` ('auto'|'12h'|'24h'), the `lib/ui/format-time.ts`
+ `format-time-client.ts` helpers and a `useTimeFormat` hook, a TimeFormatPicker
on /settings/appearance, and time rendering routed through the helper
(instance-row, day-list, timeline-week, rhythm-summary, conflicts-list). No
further work needed here.

## Banner-style calendar rendering (year view still pending)

Day, Week, and Month views now render real activity-name banners
colored by first tag. Month view collapses overflow into "+N tag ·
+M tag" lines grouped by first tag. Still pending:

- **Year view**: density heatmap; click a month → zoom. Cells are
  too small for name banners, so the design needs a different
  approach (dot per activity, or per-month aggregate).

## Form-type activities (survey-style completion)

✅ **v1 DONE (migration 0092)** — see "Structured-input activities" for the
shared schema. Field types: Short/Long text, Number (unit/min/max), Scale
(1–5 default, custom range), Pick one, Pick several, Yes/No, Date, Time,
Duration (entered as h + min, stored as whole minutes — also usable as a
value-goal metric "min" and charted in History); each
with label, optional hint, Required, reorder/remove. Completing opens
`FormEntryModal` (required check client + server); answers live on the
completion with a schema snapshot. Past answers: view + **Edit** in the activity
modal's "Logged" section (`updateCompletionEntry`, validated against the
snapshot). History shows a trend chart per Number/Scale question, counts tables
for Pick/Yes-No, and every logged entry. Multi-time / Target Count rows show
"📋 +1" (each submission is one completion). Hidden in community / coach /
invitation / copy forms (`showEntry` opt-in). STILL TODO from the spec below:
revision rows (edits currently overwrite), conditional fields,
a dedicated analytics page with date-range/tag
filters.

Asked for. A NEW activity kind ("Form") alongside the existing
single/daily/weekdays/interval/frequency rhythms — really an
orthogonal "what does completing this activity LOOK like" axis.

Today completing an activity is a one-tap binary verdict (Complete /
Missed). A Form activity replaces the Complete button with a "Form"
button that pulls up a modal containing a user-defined survey/form
(Google-Forms-style fields), and submitting the form is what records
the completion — with the field values stored as structured data so
they can be charted and analyzed later.

**Authoring (creation/edit flow):**
- In "Add activity" (and Edit Rhythm) add a "Form" toggle/section
  alongside the rhythm picker. Opens a form builder.
- Field types to support, in priority order:
  - Short text / Long text
  - Number (with optional min/max/unit suffix like "lbs", "min")
  - Slider / scale (1–5, 1–10, custom range)
  - Single-select (radio) / multi-select (checkboxes)
  - Date / time / duration
  - Yes/No
- Per-field: label, required flag, optional default, optional help
  text. Reorderable. Add/remove fields freely on Edit Rhythm.
- Form schema lives on the activity (new column, e.g.
  `activities.form_schema jsonb`). Versioning matters: editing the
  schema must NOT invalidate past submissions; either snapshot the
  schema-version-id onto each submission OR keep the schema
  append-only with field-deprecation flags. (Snapshot is simpler.)

**Completion (run-time flow):**
- The day list / grid / modals replace "Complete" with "Open form"
  (or just "Form"). Tapping opens the form modal pre-filled with the
  current schema.
- Submitting the form:
  - Creates the usual `completion` row (so streaks, X/Y, and
    everything else keep working unchanged).
  - Plus a new `completion_form_responses` row holding the answers
    as jsonb + a snapshot of the schema-version-id used.
- "Missed" still works the same way (skip the form entirely).
- Edits to a past submission allowed via History → modal → edit
  (creates a revision row rather than mutating in place, so the
  audit trail stays clean).

**Surfacing the data:**
- History (per activity, all-activities, and the future graph view)
  shows each completion as a row with its form values inline (or a
  "View response" expander for long forms).
- Analytics / graphs (own section or under Total view):
  - Numeric / slider fields → line graph or histogram over time.
  - Single/multi-select → bar chart of value frequencies.
  - Filter by date range / tag.
- Friend view: if the activity is shared with progress, the friend
  sees the same form on a completed row (read-only).

**Storage sketch (subject to schema review when this lands):**
```
activities.form_schema jsonb   -- null = legacy non-form activity
activities.form_version int    -- bumped on every schema edit
completion_form_responses (
  completion_id uuid PK FK,
  schema_version int,
  answers jsonb                -- { field_id: value }
)
```

**Out of scope for v1:**
- Conditional/branching logic (show field B only if A == "Yes").
- Multi-page forms.
- Public/anonymous form submission. This is for the OWNER and their
  friends only — not a public form-collection tool.

This is a meaningful build (new schema, new mutation path, new
visualizations) — pick it up as a contained phase, not a one-off.

## Grid view follow-ups

Grid view shipped with Week / Month / Total / Custom ranges, column-
header click-to-sort, in-place ActivityModal opens, an inline tag
filter, and a per-view "Unlabeled (N)" jump chip. Custom range
re-uses the Total heatmap layout and shifts by window-width on prev/
next. Still to do:

- **Group rows by activity tag** — ✅ DONE (opt-in). A "Group by tag" toggle in
  the grid (default off → unchanged flat list) inserts a tag-group header row
  before each primary-tag bucket (alphabetical, "No tag" bucket last); shared
  `buildGridItems` + `TagGroupHeaderRow` across Week/Month/Total tables (all 4
  columns, header spans colSpan=4). Verified live (community Streaks grid shows
  "NO TAG (2)" when toggled) + algorithm unit-checked. ✅ The toggle is now
  remembered per browser (localStorage `mission-grid-group-by-tag`, shared by
  personal/friend/community grids). ✅ Groups collapse/expand (tap the header; remembered per browser).
- ✅ **Color cells by activity tag** DONE — opt-in "Tag colors" toggle: done
  cells use the first tag's color; missed / unlabeled keep theirs.
- ✅ **Quick-complete from grid cell** DONE — tapping a pending (unlabeled /
  scheduled) cell on the personal Grid opens a small popover (`GridQuickActions`)
  with Complete (+1 for frequency / multi-time; 📋 Form / 🏋 Start opens the
  entry flow) / Missed / Open…; the cell recolors at once and the row's
  success % / streak refresh. Done/missed cells still open the full modal.
  Friend/community grids are read-only, so no port.
- **Frequency rhythms ("3× per week")** currently get one cell per
  anchor day. Consider showing "2/3 done" per period instead — would
  pair well with the tag-grouping above (you'd see weekly tag totals
  alongside the daily-rhythm rows).
- **Year / multi-year range** — Total scales but a 5-year heatmap
  has very small cells. Consider a "summary by week" layout option
  (1 column per week, cell = "X of Y done" that week) as a
  visualization alternative.

## Calendar export — subscribe to Mission from iPhone/Android/Google/Outlook

✅ DONE (migration 0025, fixed by 0069): per-user read-only ICS feed at
`/api/calendar/<token>.ics` (random rotatable `profiles.ics_token`, NOT the user
id), served by `app/api/calendar/[token]/route.ts` via the anon-safe SECURITY
DEFINER `get_instances_by_ics_token` RPC (−30..+180 day window), built by
`lib/domain/ics.ts`, with a "Calendar sync" section on /settings/appearance
(enable / copy http+webcal URL / rotate / disable), actions in
`app/actions/appearance.ts`. NOTE: the feed was returning 404 because the 0025
RPC wasn't present in the live DB (the `ics_token` column was) — migration 0069
re-creates the RPC + reloads the PostgREST schema cache. Apply 0069, then verify
the feed returns a VCALENDAR. Two-way sync (OAuth) remains out of scope.
✅ Multi-time nicety DONE: the feed now emits one VEVENT per scheduled time
(a twice-a-day activity shows twice), each with a per-time UID suffix
(`instance-<id>-HHMM@mission`) so calendars dedupe each occurrence; no times →
a single all-day event. `IcsInstance.scheduledTimes: string[]` + fan-out in
`buildCalendar`. Original plan below for reference:

- Expose a per-user **read-only ICS feed** at
  `/api/calendar/:userToken.ics`. The token is a random per-user secret
  stored on `profiles.ics_token`; the user can rotate it from settings
  to revoke old subscriptions. The token must NOT be the user id.
- The feed emits a `VEVENT` per scheduled `activity_instance` in a
  rolling window (e.g., -30 days .. +180 days) and includes a stable
  `UID` of `instance-<uuid>@mission` so calendar apps deduplicate
  correctly on resync.
- DTSTART picks the first entry from `scheduled_times` if present;
  otherwise an all-day event (`DTSTART;VALUE=DATE:`).
- Each event's `LAST-MODIFIED` reflects the activity's `updated_at`
  so edits propagate on the next sync.
- Subscribe URLs the user copies into their calendar app:
  - iOS: Settings → Calendar → Accounts → Add → Other → Subscribed
    Calendar (or open `webcal://...` link from Mail).
  - Google Calendar: "Other calendars" → "From URL".
  - Outlook: Add calendar → Subscribe from web.
  - Android: depends on the calendar app; most modern ones consume the
    same URL via Google Calendar sync.
- Done as a follow-up phase; doesn't block dashboard work.

Two-way sync (Mission ↔ Google Calendar via OAuth) is a much bigger
piece (token refresh, change-detection, conflict resolution) and is
explicitly out of scope for this read-only ICS phase.

## Pending mobile follow-ups (post Phase 2c)

The web layout is significantly better than iPhone Safari per user
testing. Audit and polish for mobile:

- Touch-target sizes (44×44 minimum for everything tappable). Many
  buttons currently smaller.
- Modal should slide up from the bottom on phones (it already does
  with `items-end sm:items-center`) — verify it's actually usable, not
  cut off behind the address bar. Test with `100svh` everywhere a
  viewport-height is used.
- Day-list scroll container's `max-h-[68svh]` might fight the mobile
  keyboard; test with the date input focused.
- Activity form: the multi-daily times rows likely wrap awkwardly;
  Schedule grid-cols-2 might be cramped on small phones.
- ✅ Phone Week view = stacked days (3 items, then "+N more"), on every calendar.
  The whole Week body is ONE shared component (`WeekBoard` + the pure, tested
  `lib/domain/week-layout.ts`); surfaces only say what a tap does.
- Year view's 3-up mini-month grid is probably tiny; switch to 2-up
  or 1-up on `sm:` breakpoint.
- Add a hamburger or bottom-tab nav on mobile (currently header
  buttons wrap onto two lines).
- `text-[10px]` and `text-[9px]` font sizes might be unreadable on
  high-DPI phones; bump or rely on `text-xs` minimum.

Also still pending from prior rounds (defer until mobile polish):
- Reminders.
- ✅ Year view "scroll between years" (done — see that section).

## Wording / UX reminders

- **Rollover-missed rows only surface in the origin day's dropdown.**
  When a missed instance rolls forward and gets marked missed on a
  later day, the Completed/Missed dropdown on the LATER day doesn't
  show it — the row is still keyed to its original `scheduled_for`,
  so it appears in that origin day's dropdown instead. Might be
  worth changing so the dropdown of the day the miss was *decided
  on* surfaces the row (or shows both). Not sure yet — leaving as a
  potential future change.
- **Future-date complete warning** ✅ DONE — now gated by a client preference
  (localStorage-backed `useConfirmFutureComplete`, default on), toggled in
  Settings → Appearance → "Completion prompts". Went localStorage-only (like the
  theme/time-format prefs) instead of a `profiles` column — simpler, no migration;
  revisit if cross-device persistence is wanted. All four future-date confirm
  sites in instance-row (complete/missed, personal + collective) respect it.
- **Uncomplete from Month view** — green ✓ boxes are currently read-only.
  Add a `revertCompletion(instanceId)` server action and make green boxes
  click-to-revert (with `window.confirm("Mark this as not done?")`).

## Architectural: projection-model recurrence (defer until scale demands it)

Today every occurrence of every recurring activity is *materialized* —
a real row in `activity_instances`. We picked this because each
occurrence carries its own state (pending / completed / missed,
X-of-Y progress, FK joins from `completion_instances`), and simple
SQL joins beat projecting-at-query-time for the dashboard views.

The cost: indefinite rhythms have to be materialized to *some*
horizon. We currently top up to ~1 year ahead via
`ensureInstancesBackfilled` so "forever" rhythms feel forever as the
user navigates. At 10 active daily activities, 1 year = ~3,650 rows
per user; trivial.

The "right" answer at larger scale is a **projection model**, the
same shape iPhone Calendar / Google Calendar use:
- Store the recurrence RULE only on `activities`.
- At view time, expand the rule against the visible window and join
  against a small `instance_overrides` table that only has rows for
  occurrences whose state diverged from default (completed, missed,
  user-edited time, etc.).
- Mutations that touch an occurrence (complete / miss / progress)
  INSERT into `instance_overrides` lazily.

Tradeoff: query-time projection is more code than a simple `WHERE
scheduled_for BETWEEN x AND y`. The 1-year materialization gives us
~95% of the UX win at ~5% of the engineering cost. Revisit when
either (a) per-user row counts cross a few hundred thousand or (b)
backfill latency becomes user-visible.

## Permanent-delete from Archived only

(Per user spec.) Active activities can only be archived (soft-delete).
Permanent deletion is a deliberate two-step action that requires the user
to navigate to the Archived section and confirm. The `deleteActivity`
server action exists for this; UI is wired in the All-activities page's
Archived section only.

## Year view "scroll between years" ✅ DONE (verified 2026-11-29)

The Year view now scrolls vertically through stacked years (2014–2038 rendered,
cold-opens on the current year). Original note: the initial Year view rendered
the current year only with prev/next arrows.
The user mentioned wanting to scroll up/down to other years (à la iPhone
Calendar's vertical-scrolling year layout). Add as a follow-up: render
3-5 years stacked, lazy-load more as the user scrolls.

## Phase 2c+ (planned but not started)

- **Multi-Daily as a modifier** combinable with other rhythms ("every 3 days,
  twice a day"). Currently mutually exclusive in the form.
- **Reminders** — per-activity, multiple per activity, configurable time
  before (minutes / hours / days / weeks), per-channel (in-app first,
  then email, then SMS, then push).
- **Notification delivery** — cron / scheduled function fires reminders.
  Start with in-app + email via Resend. When this ships, the per-time
  fan-out (see "Multi-time reminders verification" above) must be in
  the schedule generator, not the activity model.
- **Activity-level visibility + friends + clans** — schema field is in
  place from day 1; UI/sharing layer not built.
- **Skill aggregation** — promote frequently-used tags into "skills"
  with progression (the original RuneScape-inspired vision).
- **Deploy to Vercel** — get a real URL so phone PWA install works
  outside home wifi.

## Known quirks / cleanup

- **Supabase free tier pauses after ~7 idle days.** `vercel.json` runs a daily
  cron on `/api/ping` (one tiny query) to keep it active. Not guaranteed by
  Supabase; Pro projects aren't paused.

- Drizzle migration snapshots are out of sync with `schema.ts` since
  the 0002 custom unification migration; `drizzle-kit generate` would
  prompt to resolve renames. Future migrations should stay `--custom`
  until we re-sync.
- "Today" date math uses server UTC, not the user's profile timezone.
  Travel quirks acknowledged in the design doc; revisit when TZ
  settings ship.
- ✅ Swapped the deprecated `vite-tsconfig-paths` plugin for Vitest's
  native `resolve.tsconfigPaths: true` (package removed; 97 tests pass).
- **Two tabs in one browser share the same login.** Auth is cookie-based
  (`@supabase/ssr` — `createBrowserClient` + server/middleware read the
  same cookies), and cookies are per-browser-profile, not per-tab. So
  signing into account B in one tab silently switches the other tab to
  account B too. This only bites multi-account *testing*; for that use an
  incognito window, a second browser, separate Chrome profiles, or
  Firefox containers (each has its own cookie jar). Making the app itself
  support two logins in two normal tabs would mean moving the session off
  SSR cookies (or layering a tab-scoped `sessionStorage` token on top),
  with real security/page-load tradeoffs. Assume this is moot once this
  becomes a real end-user app (nobody runs two of their own accounts at
  once) — only revisit if simultaneous multi-account in one browser
  becomes an actual product feature.
