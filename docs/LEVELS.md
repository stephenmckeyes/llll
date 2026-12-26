# Levels: plan

Nothing here is built. /levels only lists areas (an older list than this one).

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
  200 m), Middle distance (400 m to a mile), Distance (5K to marathon), Ultra
  (beyond). A 50 in one is not a 50 in another; they help each other only through the
  shared abilities. Favoriting one is how you pick a target.
- **Hiking** is one skill with a pack weight box (blank = 0). Running is separate; they
  share the engine.
- Only running and hiking at first. A skill is split only when its parts need
  different training.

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

For odd distances, interpolate record speed between the listed ones (log distance).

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

- **Pace can hold a level back but never push it up.** To earn a level the day must
  average at least 4 effort km/h at level 25 and 5 from level 50 up (even steps
  between, 2 at level 1; total time, stops included). 5 is a steady walk, about 3.1 mph
  on the flat, so nothing is gained by running with a pack. No time given: the level
  counts but is marked "pace unknown".
- **Every run also counts as a hike with no pack.** A hike never sets a running level.
- **Nothing over 60 lb counts.** Beside the box: "Keep it under 40% of your body weight."
- Next-level advice is always more distance or climb, never more weight.
- Does not cover technical ground, altitude or cold.

## Predicting adventures, and starting from nothing (proposed)

Predicting whether someone can do an adventure is the main job of levels.

- **One question to start**: "What's your biggest hike or walk in the last year?" with
  a few choices or exact numbers, and a skip. It gives an estimated level right away.
- **Adventures fill in the data.** Each has a known distance and climb, so finishing
  one asks only for the time and how hard it felt (easy / hard / my limit).
- **Verdict on each adventure**: Ready (up to 3 levels above yours), Stretch (up to 12),
  Not yet. Never locked. Beside it, your expected time from your usual pace.
- **Confidence is always visible**: estimated, proven, or proven a while ago.

## Evidence used

- Running transfers best to other sports, swimming least: [Tanaka 1994](https://pubmed.ncbi.nlm.nih.gov/7871294/).
- VO2max falls 6–14% after 3–6 weeks off in trained athletes: [2024 review](https://pmc.ncbi.nlm.nih.gov/articles/PMC10853933/).
- Coordination on a ski simulator persisted 10 years, scores fell (5 people): [study](https://hal.archives-ouvertes.fr/hal-00915740).
- Aerobic share: 200 m 29%, 400 m 43%, 800 m 66%, 1500 m 84%: [Spencer & Gastin 2001](https://pubmed.ncbi.nlm.nih.gov/11194103/).
- One walking equation fitted from no pack to 66% of body weight, walking speeds only: [LCDA backpacking](https://pmc.ncbi.nlm.nih.gov/articles/PMC8919998).
- 400 m + 800 m + 5 km predicts recreational runners within about 8%: [study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7664951).

## Linking other apps (checked Dec 2026; re-check before building)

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
