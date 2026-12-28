# Levels: plan

**Built (migration 0106):** running and hiking levels, the starting question, run and
hike logging, and Ready / Stretch / Not yet on adventures. Rules in
`lib/domain/levels.ts` (tested); levels are worked out from results on read, never stored.
**Built (0107, 0109):** challenges and "Road to" paths; favorites and the ability pages.
**Built (0110):** sleep and nutrition status, reminders to update a level.
**Built (0115):** the sleep check-in and the weekly food check.
**Built (0116):** strength and muscular endurance, from lifts.
**Not built:** Experience, other people seeing your level,
and anything that measures mobility or balance.

## Agreed with the user (Dec 25, 2026)

- **One kind of level**: objective, same for everyone, no age grading,
  self-reported. No XP, consistency score or personal tag skills. (Built, then
  removed; `tags.counts_as_skill` / `tags.skill_key` and their functions remain
  in the database, unused.)
- **Levels exist because adventures need them.** No outdoors, practical, mind or
  community areas until an adventure calls for one. Climbing, water and snow
  sports are fitness.
- **Two linked layers**: abilities (always shown) and skills (favorite the ones you
  want beside them). One result can feed several. Any page is reachable by several
  paths: ability → skill → the entries that prove it.
- **Abilities**: strength, muscular endurance, power, aerobic endurance, anaerobic
  endurance, mobility, balance. Hypertrophy is a training goal, not an ability.
- **Sleep and nutrition** are health basics: shown as a status, never a level.
- **Every skill has an engine and a sport-specific half.** The engine comes from the
  abilities and carries over between sports; the other half is earned only by doing
  that sport. Each fades on its own clock.
- **Old results become less certain**; they don't vanish.
- Missing data reads "at least this good" with the test that would sharpen it. It is
  never called a weak link.
- Trails: Anchorage / Chugach first, from USGS data, about 30–40, drafts for approval.

## Also agreed (Dec 26, 2026)

- **Number plus meaning**: "Aerobic 52: 9:30 a mile for an hour". Each level is
  defined by a result, so the next level is always a concrete target.
- Name the second half **Experience**: for running it is mostly legs used to the
  miles, for skiing mostly technique. Fade speed is set per sport.
- **Running is four separate skills, with no overall running level**: Sprint (to
  200 m), Middle distance (over 200 m to a mile), Distance (over a mile to marathon), Ultra
  (beyond). A 50 in one is not a 50 in another; they help each other only through the
  shared abilities. Favoriting one is how you pick a target.
- **Hiking** is one skill with a pack weight box (blank = 0). Running is separate; they
  share the engine.
- Only running and hiking at first. A skill is split only when its parts need
  different training.

## The pages (built)

Levels (Fitness, Sleep, Nutrition) → ability → skill → results. Fitness is **one list of
abilities** (user, Dec 27), never one merged number (see below). Any ability, skill, strength
area or exercise can be starred onto the first page. Every page has "Find a coach", which opens
the coaches for that thing (`lib/domain/coach-specialties.ts`). An ability's level comes from the same results
(`lib/domain/abilities.ts`):

| Ability | Tested by | Skills listed |
|---|---|---|
| Aerobic endurance | Runs from about a mile up | Distance, Ultra, Middle distance, Hiking |
| Anaerobic endurance | Runs of 300 m to 1 km | Middle distance, Sprint |
| Power | Runs up to 200 m | Sprint |
| Muscular endurance | Lifting sets over 10 reps | Exercises |
| Strength | Lifting sets of any length | Areas, then exercises |

Muscular endurance is about lifting (user, Dec 27), so hikes and ultras no longer feed it.

With no direct test it shows "At least": a run's average pace was held over some stretch
of every shorter distance in it, and a timed hike is worth at least its effort distance
covered on the flat in that time. Each page shows this level and the next with progress
between them, then the training that gets you there. How to find a level is said only on a
skill with no results. "Most room to grow" compares tested abilities only
and needs a gap of 5.

## Strength (built, migration 0116)

- **Strength → area → exercise → your sets.** Areas: chest, shoulders, back, arms, core, front
  of legs, back of legs.
- **Total weight moved, one standard for everyone** (user's decision). How well you move your
  own body uphill is already covered by hiking and running.
- **Bodyweight moves become weight moved**: a share of body weight plus anything added. A
  push-up is about [64%](https://pmc.ncbi.nlm.nih.gov/articles/PMC7386139/); a pull-up is
  counted as all of it. Only weight is needed, never height.
- **Body weight is asked only when someone logs one of these.** Skipped = assume 50 kg, so the
  level reads "At least" and can only go up. Private, and dated, because it changes.
- **One lift feeds several areas.** Bench press measures the chest; for shoulders and arms it
  sets only a floor (60% of its level), so bench alone can't claim strong shoulders.
- **Any rep count works.** Epley: one-rep max = weight × (1 + reps ÷ 30). Over 10 reps that
  [estimate gets poor](https://arxiv.org/pdf/2603.17495v1.pdf), so a longer set counts as a set
  of 10 for strength (a floor) and in full for muscular endurance (up to 100 reps).
- **An area's level is its best measured lift.** The Strength level is the weakest of push, pull
  and legs, and appears once all three have a lift. A weak curl or lateral raise never lowers it.
- **Workouts count by exercise name**, including ones logged before this existed. Names
  outside the list are logged as usual and give no level. Machines differ too much between gyms
  to give one either.
- A set beyond any real record is refused as a typo.

**The table.** One-rep max in kg; even steps between the listed levels:

| Level | Squat | Bench | Deadlift | Overhead press |
|---|---|---|---|---|
| 1 | 20 | 15 | 25 | 10 |
| 25 | 66 | 47 | 80 | 32 |
| 50 | 152 | 115 | 178 | 73 |
| 75 | 225 | 174 | 260 | 108 |
| 99 | 305 | 235 | 355 | 147 |

It was matched to the running table, so the same number should mean about the same amount of
training. A running level 25 sits at the published beginner average, 50 between intermediate and
advanced, and 75 just past elite ([running](https://runninglevel.com/running-times)). The strength rows
sit in the same places against [published lift averages](https://strengthlevel.com/strength-standards).
Every other exercise (about 50) is a share of one of these four, from the same source: a front
squat is about 80% of a squat. **Unchecked:** those averages come from people who log lifts online,
who are probably stronger than most people. Real users' results are the better test.

## Two fitness numbers (built; replaces "one Fitness number")

- **Endurance and Strength, side by side.** They are different kinds of fitness, and an average
  lets one hide the other. In a study of UK adults, [each predicted mortality separately and
  people high in both did best](https://pubmed.ncbi.nlm.nih.gov/29594847/).
- **Lacking one is shown, not averaged away**: a "Most room to grow" tag on the lower one when
  the gap is 5 or more, and "Add strength for the full picture" when only one is known.

## Sleep (built, migration 0115)

What the evidence says:
- **Tracking alone helps a little.** Wearables gave
  [small gains and no change in insomnia severity](https://www.jmir.org/2026/1/e93496); feedback
  with guidance [did better](https://pmc.ncbi.nlm.nih.gov/articles/PMC10485571/).
- **Tip lists don't add much.** Of the parts of insomnia therapy,
  [limiting time in bed and leaving bed when awake help; sleep hygiene education doesn't, and
  relaxation may not](https://boris.unibe.ch/191753/8/Furukawa_JAMAPsychiatry_2024.pdf).
- **Regular hours matter**: they [predicted mortality better than sleep length](https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501)
  (a link, not proof of cause).

The design:
- **Morning check-in, three taps**: asleep, awake, how rested (1–5). Times prefilled.
- **Three measures against the ideal, no level**: enough (7+ h), regular (within an hour), rested.
- **One change at a time**, chosen from the weakest measure, added to the calendar as a normal
  activity for two weeks, then shown before / after: same wake-up time every day; bed 30
  minutes earlier; out of bed if awake about 20 minutes.
- **Limits**: trouble sleeping 3+ nights a week for months, or loud snoring with gasping, says to
  see a doctor. The app never tells anyone to cut their time in bed.
- Our own questions. The best-known short survey, RU-SATED, is
  [copyrighted and needs permission](https://sleep.pitt.edu/sites/default/files/assets/Ru-SATED%20v4.0_2024_06_04.pdf).

## Nutrition (weekly check built, migration 0115)

What the evidence says:
- **Logging often goes with losing weight**, but [fewer than half still logged after week 10](https://pubmed.ncbi.nlm.nih.gov/31155473/).
- **Simple logging did about as well** in small trials: [high-calorie foods only vs. everything](https://pmc.ncbi.nlm.nih.gov/articles/PMC9469733)
  (4.0% vs 5.7%, not a clear difference), and [97% vs 49% of days logged](https://formative.jmir.org/2022/12/e42191/PDF)
  with the same weight change.
- **Calorie numbers are rough**: individual errors spread [about 20%](https://pubmed.ncbi.nlm.nih.gov/7869932/).
- **Some risk**: calorie apps are [linked to eating-disorder symptoms](https://pubmed.ncbi.nlm.nih.gov/28214452/),
  most when used for weight or shape. Which causes which is unknown.

The design:
- Built: the weekly check and optional protein. Calories and macros are not built.
- **Everyone: a weekly one-minute check** of about nine food habits (vegetables, fruit, whole
  grains, beans and nuts, fish, sugary drinks, sweets, processed meat, alcohol), modelled on short
  screeners such as [Mini-EAT](https://pmc.ncbi.nlm.nih.gov/articles/PMC9973598) with our own questions.
  Shown as "6 of 9 on target" plus one change to try. Replaces counting servings.
- **Optional: protein a day**, for people working on strength.
- **Optional: calories and macros**, off until someone picks a weight goal. Weekly averages, no
  red numbers, no streaks. Needs a food database.
- **No micronutrients**: too much logging for the accuracy. The food habits cover most of it.

## What the scale means

- **99 is near-impossible but reached by real people**: about the US Olympic Trials
  standard (marathon 2:16), not the world record. Results beyond it still show 99.
- **A level is a promise to a partner**: "I can take you on this and you won't be dead
  weight." So the level other people see is the current one, from recent results; an
  old best is shown separately with its date.
- **The training partner test** (user's rule): two people at the same level can do
  the same workout, both finish it properly and both benefit, even if one is clearly
  better. In running, about 3 levels apart should still work. It needs similar
  Experience too: level says how fast, experience says how far.
- 1 first time, 25 comfortable beginner, 50 well-trained amateur, 75 among the best
  locally, 99 Olympic Trials.
- One scale for everyone. The app says nothing about differences between groups.

## Running tables (draft 2)

Even steps of **speed** between three fixed points, each a share of the world record
speed as of Dec 2026 (frozen, so levels never move):

| Distance | Level 1 | Level 50 | Level 99 |
|---|---|---|---|
| 200 m | 44% | 72% | 93% |
| 400 m | 36% | 68% | 93% |
| 800 m | 28% | 64% | 93% |
| Mile | 20% | 60% | 90% |
| 5K and up | 20% | 60% | 88% |

For odd distances, interpolate between the listed ones (log distance). Under 200 m the
200 m shares apply, with records of 6.34 (60 m) and 9.58 (100 m); 60 m is the shortest
that counts. Anything faster than the record is refused.

| Level | 200 m | 400 m | 800 m | Mile | 5K | 10K | Half | Marathon | 50K | 100K |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 0:44 | 2:00 | 6:00 | 18:33 | 1:03 | 2:11 | 4:44 | 9:58 | 13:14 | 30:28 |
| 25 | 0:33 | 1:23 | 3:41 | 9:22 | 31:48 | 1:06 | 2:24 | 5:02 | 6:41 | 15:23 |
| 50 | 0:27 | 1:03 | 2:38 | 6:11 | 20:59 | 43:38 | 1:35 | 3:19 | 4:25 | 10:09 |
| 75 | 0:23 | 0:53 | 2:08 | 4:56 | 16:57 | 35:15 | 1:17 | 2:41 | 3:34 | 8:12 |
| 99 | 0:21 | 0:46 | 1:49 | 4:07 | 14:18 | 29:45 | 1:05 | 2:16 | 3:00 | 6:55 |

A part's level is the best proven result in it. Easy runs therefore never lower it.

Checks: the median finishers in [35 million results](https://runrepeat.com/how-do-you-masure-up-the-runners-percentile-calculator)
land at 25 (5K 31:28), 32 (10K 57:15) and 25 (half 2:24:03). Level 99 matches the
[2028 Trials marathon standard](https://usatf.org/news/2025/usa-track-field-announces-standards-for-2028-u-s-o)
and is close to reported [2024 Trials minimums](https://www.sportskeeda.com/us/olympics/news-us-olympic-trials-2024-track-field-men-s-women-s-qualifying-standards)
(200 m 20.60, 400 m 46.00, 800 m 1:47.50). The middle is unchecked.
Records: [Track & Field News](https://trackandfieldnews.com/records/mens-world-records/),
[half marathon](https://marathonhandbook.com/kejelcha-half-marathon-world-record-ratified/),
[mile](https://therunningchannel.com/running-records-2026/).

## Hiking table (draft 3)

Your biggest single day (within 24 hours), in effort km:
`(km + climb in m ÷ 100) × (1 + 0.005 × pack lb, counting at most 60 lb)`
The first half is the [ITRA rule](https://itra.run/About/DiscoverTrailRunning); the pack
half is a rough approximation that needs no body weight.

| Level | Effort km | For example, no pack |
|---|---|---|
| 1 | 2 | 1.2 mi flat |
| 10 | 6 | 3 mi, 400 ft up |
| 25 | 13 | 6 mi, 1,000 ft up |
| 50 | 34 | 15 mi, 3,300 ft up |
| 75 | 65 | 28 mi, 6,600 ft up |
| 99 | 120 | 50 mi, 13,000 ft up |

Between rows, interpolate on the log. The
[Norwegian foot march](https://www.norway.no/contentassets/97a0b1fe76d244ffa647955676546d3f/nfm-guidelines-2025-v1.7.pdf)
(30 km, 11 kg) is level 50 and the [Army 12-mile march](https://www.army.mil/article-amp/54015)
(35 lb) is about 40.

- **Pace can hold a level back but never push it up.** A day is expected to average 4
  effort km/h up to a level 25 day, rising to 5 (about 3.1 mph on the flat) from a level
  50 day, stops included. Slower than that counts as a proportionally shorter day. This
  replaced a hard cutoff, which dropped a huge day from the 90s to under 50 for being
  slightly slow. No time given: the level counts and the page says "pace unknown".
- **Every run also counts as a hike with no pack.** A hike never sets a running level.
- **Nothing over 60 lb counts.** Beside the box: "Keep it under 40% of your body weight."
- Next-level advice is always more distance or climb, never more weight.
- Does not cover technical ground, altitude or cold.

## Predicting adventures, and starting from nothing 

Predicting whether someone can do an adventure is the main job of levels.

- **One question to start**: "What's your biggest hike or walk in the last year?" with
  a few choices or exact numbers, and a skip. It gives an estimated level right away.
- **Adventures fill in the data.** A hike or run goes on the calendar as a workout with
  its distance and climb filled in, so completing it only asks for the time. (How hard it
  felt is not built.)
- **Verdict on each hike or run**: Ready (up to 3 levels above yours), Stretch (up to
  12), Not yet. Never locked. Run adventures are judged on runs only. Expected time comes
  from your median pace over the past year. Trips over a day are judged per day.
- **Current means the past 365 days.** Older results show as "Proven 2024" or a past best.
- **Confidence is always visible**: estimated, proven, or proven a while ago.

## Sorting what gets logged (built)

Each exercise in a workout has a type: Sets, Run, or Hike / walk. The type decides what is
logged and what it proves; a run's distance then picks its skill, so nobody chooses
"Middle distance" by hand. Later sports are new types. Results come from workouts,
adventures marked done, and ones entered on /levels.

## Challenges and "Road to" paths (built, migration 0107)

- **Challenges** mark terrain that fitness can't cover, each in three steps:
  scrambling (hands now and then / sustained / a fall would be serious), river crossing
  (ankle, calm / knee deep / fast or needs a group), exposure (brief / long / narrow
  ridge), snow and ice (patches / traction / ice axe), altitude (8,000 / 11,000 /
  14,000 ft). More can be added: no cap. Wording needs checking by experienced people.
- Most adventures have none, so having one should stand out. Sort by severity and
  highlight any step above what the person has done.
- People who did an outing mark it; the harder answer shows until an admin settles a
  disagreement.
- Marked a few at a time. **An unmarked trail must read as "not checked", never "none".**
- Doing an adventure proves its steps; "I've done this elsewhere" covers the rest.
- **"Road to ___"**: a named path of 4–6 adventures to a big goal, with progress. Suggested
  automatically from challenges and level, or made by hand.
- **Later**: people curate their own adventures with a storyline and requirements.
- Always recommendations, never locks.

## Evidence used

- Running transfers best to other sports, swimming least: [Tanaka 1994](https://pubmed.ncbi.nlm.nih.gov/7871294/).
- VO2max falls 6–14% after 3–6 weeks off in trained athletes: [2024 review](https://pmc.ncbi.nlm.nih.gov/articles/PMC10853933/).
- Coordination on a ski simulator persisted 10 years, scores fell (5 people): [study](https://hal.archives-ouvertes.fr/hal-00915740).
- Aerobic share: 200 m 29%, 400 m 43%, 800 m 66%, 1500 m 84%: [Spencer & Gastin 2001](https://pubmed.ncbi.nlm.nih.gov/11194103/).
- One walking equation fitted from no pack to 66% of body weight, walking speeds only: [LCDA backpacking](https://pmc.ncbi.nlm.nih.gov/articles/PMC8919998).
- 400 m + 800 m + 5 km predicts recreational runners within about 8%: [study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7664951).

## Linking other apps (checked Dec 2026; re-check before building)

For sleep: **Oura** and **Fitbit / Google** can link to a website; **Apple Health** can't without an
iPhone app. Fitbit's old connection [shut down on November 2, 2026](https://developers.google.com/health/release-notes);
the Google Health API replaces it. Oura's own notes [conflict on a 10-user limit](https://cloud.ouraring.com/docs/authentication)
before approval. An AI helper would read the same numbers, so it comes after them.

| Source | Possible? | Catch |
|---|---|---|
| Strava | Yes, for your own data | Standard-tier developers need a paid Strava subscription. Its terms bar showing one user's data to another, so linked results could not appear in friend, coach or club views. Admission isn't guaranteed. |
| Garmin | Maybe | The personal key is for your own data only. An app serving others needs the business program; reports conflict on whether it is taking applicants. |
| MyFitnessPal | No | Reported closed to new applicants. |
| Apple Health / Health Connect | Later | Needs a real phone app; a home-screen web app can't read them. It would cover most watches and food apps at once. |
| File import (GPX / FIT / CSV) | Yes, now | Manual, but no permission from anyone. |

Recommendation: file import first, then Strava for private use, then Apple Health
when there is an App Store version.

Sources: [Strava API agreement](https://www.strava.com/legal/api),
[Strava developer program update](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428),
[TechRepublic on the Strava changes](https://www.techrepublic.com/article/news-strava-api-scraping-crackdown/),
[Garmin program FAQ](https://developer.garmin.com/gc-developer-program/program-faq),
[MyFitnessPal access report](https://nirmitee.io/blog/myfitnesspal-api-integration-guide/).
