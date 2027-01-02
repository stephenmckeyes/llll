# Levels: plan

**Built (migration 0106):** running and hiking levels, the starting question, run and
hike logging, and Ready / Stretch / Not yet on adventures. Rules in
`lib/domain/levels.ts` (tested); levels are worked out from results on read, never stored.
**Built (0107, 0109):** challenges and "Road to" paths; favorites and the ability pages.
**Built (0110):** sleep and nutrition status, reminders to update a level.
**Built (0120):** a set bedtime with nights on target, and a level from your own food plan. They
replaced the 0115 check-in and weekly food survey.
**Built (0116):** strength and muscular endurance, from lifts.
**Built (0133):** how each day with the food plan went, and the workout plan.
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
- **Sleep and nutrition** are health basics. Sleep is a status (nights on target), never a level.
  Nutrition is a level (user's decision, Dec 28), worked out from the person's own food plan.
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

**The first page is small on purpose** (user, Dec 31): what the next mission takes, then starred levels, then the last ones someone
did, about five rows in all. Sleep, Nutrition, Fitness and Skills & certs are always in a bar at the bottom ("the basic 4 should
always be visible"), with a dot when something's waiting there. Every level is on `/levels/all`. Levels are the result of what gets done, not a
list to fill in, and right after a workout a popup says what it moved (`lib/domain/gains.ts`).

Levels (Fitness, Sleep, Nutrition, Skills) → ability → skill → results. Fitness is **one list of
abilities** (user, Dec 27), never one merged number (see below). Any ability, skill, strength
area or exercise can be starred onto the first page. Every page has "Find a coach", which opens
the coaches for that thing (`lib/domain/coach-specialties.ts`). An ability's level comes from the same results
(`lib/domain/abilities.ts`):

| Ability | Tested by | Skills listed |
|---|---|---|
| Aerobic endurance | Runs from about a mile up | Distance, Ultra, Middle distance, Hiking |
| Anaerobic endurance | Runs of 300 m to 1 km | Middle distance, Sprint, Swimming |
| Power | Runs up to 200 m, and lifts that are fast or use the legs | Areas, then exercises, Sprint |
| Muscular endurance | Lifting sets over 10 reps | Areas, then exercises, Climbing |
| Strength | Lifting sets of any length | Areas, then exercises, Climbing |
| Mobility | Nothing yet | Climbing |
| Balance | Nothing yet | Climbing, Skiing |

Muscular endurance is about lifting (user, Dec 27), so hikes and ultras no longer feed it.

**Strength, power and muscular endurance are one set of lifts read three ways** (user, Jan 2). Same areas, same
exercises. Each rep range measures one and shows a minimum for the others: 1–10 reps strength, a fast lift of
1–5 reps power, over 10 reps endurance (`says` in `lib/domain/strength.ts`). Muscular endurance is the
weakest of push, pull and legs, like strength. Power is the better of a sprint and a fast or leg lift.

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

## Sleep (built, migration 0120)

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
- **A bedtime and wake time to aim for.** Everything else is timed from them.
- **Morning check-in**: went to bed, got up (both prefilled from the target), minutes to fall
  asleep in four rough choices. An on-time night is one tap.
- **Nights on target** out of those logged in the last 14 days: in bed and up within 30 minutes of
  the target. Nights not logged are left out, not failed.
- **Facts, not advice**: on time how often, hours asleep (7+ h), later on weekends, how long it
  takes to fall asleep ([10–20 minutes is usual](https://www.sleepfoundation.org/how-sleep-works/sleep-latency)).
- **On the calendar in one tap**, and it fills in the night (user, Jan 2: the old ones didn't, "which could be annoying"). Three ways
  to keep track, one at a time: "Slept on time" (one tap), In bed on time and Up on time (two taps, each half a night), or "Log my
  sleep", a short form with the real times. Reminders that fill in nothing: dim the lights, wind down. What's typed on the Sleep page wins over the calendar. They move
  when the target moves (`lib/domain/health-taps.ts`).
- **Limits**: trouble sleeping 3+ nights a week for months, or loud snoring with gasping, says to
  see a doctor. The app never tells anyone to cut their time in bed.
- Our own questions. The best-known short survey, RU-SATED, is
  [copyrighted and needs permission](https://sleep.pitt.edu/sites/default/files/assets/Ru-SATED%20v4.0_2024_06_04.pdf).

## Nutrition (built, migration 0120)

Since 0138 someone can have several plans and switch: each has its own level, and the days since a plan was started count for
that plan only.

What the evidence says:
- **Logging often goes with losing weight**, but [fewer than half still logged after week 10](https://pubmed.ncbi.nlm.nih.gov/31155473/).
- **Simple logging did about as well** in small trials: [high-calorie foods only vs. everything](https://pmc.ncbi.nlm.nih.gov/articles/PMC9469733)
  (4.0% vs 5.7%, not a clear difference), and [97% vs 49% of days logged](https://formative.jmir.org/2022/12/e42191/PDF)
  with the same weight change.
- **Calorie numbers are rough**: individual errors spread [about 20%](https://pubmed.ncbi.nlm.nih.gov/7869932/).
- **Some risk**: calorie apps are [linked to eating-disorder symptoms](https://pubmed.ncbi.nlm.nih.gov/28214452/),
  most when used for weight or shape. Which causes which is unknown.

The design (the user's idea, Dec 28): **write one normal week of eating, once.** No daily log.
- **The plan**: meals with a time, days, foods and amounts. Foods and amounts per 100 g come from
  USDA FoodData Central (public domain) and Health Canada's Canadian Nutrient File (Open
  Government Licence – Canada, needs the credit shown on the page): `scripts/data/foods.txt` picks them, `build-foods.mjs`
  writes `lib/data/foods.json`. Raw and cooked are separate foods. Anything else goes in from its label.
- **Plan as text** (`plan-text.ts`): paste one in, or copy instructions for any AI assistant, tell it
  what you eat, and paste its answer. Nothing about the person is in the instructions.
- **The level** (`nutrition.ts`): share of the targets met, weighted, then cubed.

| Part | Weight | Target |
|---|---|---|
| 17 vitamins and minerals | 40 | [FDA Daily Values](https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels), as on food labels; the same for everyone |
| Protein, carbs, fat, fiber | 20 | 1.6 g per kg up to 35% of calories (100 g when weight isn't given); 45–65%, 20–35% of calories; 28 g |
| Saturated fat, added sugar, sodium | 20 | under 10%, under 10%, under 2,300 mg ([guidelines](https://aafp.org/afp/2026/0700/practice-guidelines-dietary-guidelines)) |
| Calories | 10 | 80–115% of what holds weight steady (Mifflin–St Jeor); only if height and weight are given |

- **Protein aims high** (the user's call, Dec 28): 1.6 g per kg is the top of the
  [2025–2030 guideline range](https://nutrition.org/new-perspective-in-the-journal-of-nutrition-reviews-protein-recommendations-in-the-2025-2030-dietary-guidelines/)
  of 1.2–1.6. Less earns part credit. Weight counts up to a BMI of 27, since fat needs little protein.
- **Pills and powders** are at the end of `foods.txt`, with typical label amounts. Going past the
  [NIH upper limit](https://ods.od.nih.gov/HealthInformation/nutrientrecommendations.aspx) for an adult
  scores that vitamin or mineral 0. Suggestions only name food.
- **What 50 means**: about an average US diet. Sodium is [CDC's 3,463 mg](https://www.cdc.gov/nchs/data/hestat/hestat124.htm);
  [choline](https://ods.od.nih.gov/factsheets/Choline-healthProfessional/),
  [B12](https://ods.od.nih.gov/factsheets/VitaminB12-HealthProfessional/),
  [K](https://ods.od.nih.gov/factsheets/vitaminK-HealthProfessional/),
  [D](https://ods.od.nih.gov/factsheets/VITAMIND-HealthProfessional/) and
  [E](https://ods.od.nih.gov/factsheets/VitaminE-HealthProfessional/) are NIH's. **To check:** the rest of
  the average in `tests/nutrition.test.ts` is approximate; compare with USDA's
  [Table 1](https://www.ars.usda.gov/ARSUserFiles/80400530/pdf/1720/Table_1_NIN_MaleFemale_1720.pdf).
- **Followed or not** (0133): tap a day of the last week and say On plan, Swapped a meal, Half of it or Off plan. Two optional
  calendar activities remind you: every day (marking it done counts too) or Sundays, to fill in the week. From three
  marked days on, days off the plan count as an average diet (50). Unmarked = as if followed. A one-tap rating is
  [used in studies too](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3820046/), and people rate themselves a little high.
- **Meal by meal** (user, Jan 2: "that way it's not all or nothing"): "Eat my planned meals" has one tap for each meal at its own time, and
  the day counts for the share that got done. It follows the plan when meals change. "Meal prep" is a reminder, weekly.
- **A swap that's as good isn't counted against you, and five things you can see on a plate say whether it was**
  (`SWAP_CHECKS`): vegetables or fruit, protein, not mostly fried or creamy, no sugary drink, a usual amount. Four of five
  counts in full; below that, 50–75% of a day, since the rest of the day was still on plan. They're about where meals out
  really differ: about [200 more calories, more sodium and saturated fat](https://www.ers.usda.gov/data-products/charts-of-note/109668),
  and people [guess too low](https://pubmed.ncbi.nlm.nih.gov/23704170/). The cut-offs are a judgment, not from a study.
- **Care**: wide calorie range that covers losing or gaining on purpose, none under 18, never below
  1,200; a plan under 1,200 scores low and says so; no streaks or red numbers; a dietitian for
  pregnancy, health conditions and past eating disorders.
- **Limits to be honest about**: a plan isn't what's eaten; portions are guesses; cooking and brands
  shift the numbers. It ranks plans well, it isn't a lab test.

## The workout plan (built, migration 0133)

The user's idea (Dec 30): put in your week, or a rotation of any length, and it's rated the way the food plan is, on **long-term
health alone**. A powerlifter or an ultra runner can score low and be right to. It's at Levels, Fitness, Workout plan
(`lib/domain/workout-plan.ts`), optional, and never mixed into the abilities.

| Part | Weight | Full marks | Why |
|---|---|---|---|
| Cardio, hard minutes counting double | 50 | 300 min a week (150 earns 85%, 60 earns 55%) | [Most of the benefit comes early](https://pubmed.ncbi.nlm.nih.gov/35953241/): 1 hour a week went with 15% lower risk of dying, 3 hours with 27%. [Above 300–600 easy minutes there was no more to gain, and no harm](https://heart.org/en/news/2022/07/25/getting-more-exercise-than-guidelines-suggest-may-further-lower-death-risk) |
| Lifting | 30 | 2 days for upper body and for legs, 30 min in all | [30–60 minutes a week had the lowest risk](https://pmc.ncbi.nlm.nih.gov/articles/PMC9209691/), and with cardio 40% lower than neither |
| Hard effort | 10 | 30 min a week | Raises fitness faster; the smallest part because studies mostly find total cardio is what counts |
| Balance and mobility | 10 | 2 days | [Balance and functional exercise cut falls by 24%](https://www.cochrane.org/CD012424/); stretching alone has no such evidence |

- A push day and a pull day are half an upper body day each. Hard effort and lifting for a goal are in the plan for the goal's
  sake; the level still only rates health.
- **What 50 means**: active enough by the guidelines, but no lifting. Everything met = 99. More never lowers it; past
  about 140 minutes of lifting a week studies can't say whether it helps.
- The weights are a judgment built on those studies, not a formula from one. The studies follow people; they don't prove cause.
- From three marked workouts on, the level counts the share really done.
- **Up to four goals in one plan** (user, Jan 2), each with its own date: the long day builds to the nearest one of its sport, a goal of one
  kind only lightens its own kind, and after one the rest build again. "How it'll go" shows every phase before anything is saved.
- **Test weeks say TEST:** in the name ("TEST: Lifts", "TEST: Timed run"), one for lifting and one for each sport in the plan.
- **One activity** ("Workout plan") goes on the calendar. Each day carries that day's name, notes and time, and changing the plan
  rewrites the days ahead. A workout can list its exercises (sets, reps, weight, or a run, ride or swim), and its day then opens
  as that workout; what gets logged feeds the levels. A rotation uses its own kind of repeat, `cycle`, counted from the start date.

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

## Cycling, swimming, cross-country skiing, climbing (built, migration 0121)

Tables, sources and how sure each one is: [SKILL-BASELINES.md](SKILL-BASELINES.md). Code:
`lib/domain/sports.ts`. Choices made while building:

- **Cycling** works like hiking: size sets the level, slow pace holds it back, a fast one never raises
  it. Expected pace, stops included: 14 effort km/h up to a level-25 ride, 18 from level 50.
- **Swimming** is pool only, typed in metres or yards. A short pool is 1 to 2% faster; not corrected.
- **Skiing** counts from 5 km. Shorter races are compared with 50 km using pace × (distance ratio)^0.06.
  Classic counts as it is, so it reads a little lower than skating.
- **Climbing** is logged by grade. A gym climb shows as "Estimated". Rope skills are assumed (user, Dec 28).
- **What they feed:** a floor under aerobic endurance: 4 km of riding, 1.5 km of skiing or a third of
  a km of swimming count as 1 km on foot, rounded against you. A swim is also a floor under anaerobic
  endurance: 100 m of swimming is worth 400 m of running in the same time. They never touch running or hiking.
- **Why rides stop at aerobic:** a hard minute on a bike depends on hills, wind and drafting, so without a
  power meter two people's numbers can't be compared. Climbing and skiing are listed under the other
  abilities they train, without a number.

## Skills, certificates and gear (built, migration 0123)

Asked for by the user, Dec 29: things that take knowledge and practice, not only fitness, and that decide what
you can do outdoors. Skydiving was removed as a level the same day (it doesn't unlock much); its drop zones stay
in Adventures.

- **Five steps, not 1–99** (`lib/domain/steps.ts`): downhill skiing, snowboarding, surfing, whitewater, mountain
  biking. One tap to pick the hardest you can do on an ordinary day, nothing to log. The steps are the ratings
  already posted at places (run colors, river classes, trail colors), so a place and a person compare directly.
  Surfing has no standard chart, so those five are our own wording. Sources: SKILL-BASELINES.md.
- **What decides "Ready":** at a ski area or beach you choose what to ride, so the easiest part. A river or bike
  trail comes whole, so the hardest part. A rated bike trail also needs the Cycling level for its size.
- **To add a skill:** only when places are already rated for it and adventures of that type exist.
- **Certificates** (`lib/domain/kit.ts`): have it or don't, with an optional last day. A notice in the app from
  60 days before. Only names and dates, never card numbers. The date is filled in only where the length is
  confirmed (first aid, wilderness first responder, drone: two years).
- **Gear** (My gear, /adventures/gear): about 25 big things worth owning or renting, not a packing list. Each
  type of adventure implies its usual gear (a night out adds camping gear), so nobody fills in 256 entries;
  an entry can say otherwise. Small things go under "Also bring".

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
- **Rides** are compared with your cycling level, and the others like this:

| Adventure | Compared with | Ready / Stretch |
|---|---|---|
| Climb with a grade | Your hardest clean climb, plus the walk in as a hike; the harder one decides | Up to 3 / 12 levels above yours |
| Swim | Your longest swim this past year | Up to 1.25 × / 2 × as far |
| Ski | Your own skis, as effort on the hiking scale (distance ÷ 1.5 + climb) | Up to 3 / 12 levels above yours |

  Swims say that cold, waves and currents aren't counted. The swim shares and the ski conversion are
  my judgment, not published figures.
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
