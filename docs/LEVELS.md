# Levels: proposal

Status: the baseline tree and the consistency score are built (migration 0104).
Performance levels are a proposal. Nothing below "To decide" is built.

## The idea in one paragraph

Every skill has **two numbers**. The **level** says what you can do, proven by a
result. The **plus** says how reliably you show up. A 70-year-old can be Running
55, Running+ 99. XP can't tell those two apart, so XP should not decide a level.

## 1. Baseline skills (built)

Everyone has these five, always shown, even at 0:

| Area | Parts |
|---|---|
| Physical fitness | Aerobic endurance, anaerobic endurance, speed and power (ATP-CP), strength, muscle building, mobility and balance |
| Sleep and recovery | |
| Nutrition | |
| Mind and spirit | |
| Community and contribution | |

Changes from the original list: ATP-CP and power are merged (both are efforts of
about 10 seconds or less, and one test covers both), and mobility and balance is
added because it matters more with age.

Running, rowing, skiing and so on are **disciplines** under a part. Today they are
simply tags: a tag feeds the part its name fits, and the owner can change that.

## 2. The plus: consistency (built)

Share of the last 104 weeks with at least one completion, scaled to 0–99.
99 takes two years without an empty week. One bad week costs about a point, so a
long record isn't wiped out the way a streak is. It ignores age and ability.

Later: count a week only if it met the activity's goal, so one token walk
doesn't equal three runs.

## 3. The level: what you can do (proposal)

Levels run 1–99 on **absolute** standards, the same for everyone. That keeps a
level meaningful for adventures: a mountain doesn't adjust for age. An age-graded
percentage can sit beside it as extra information.

Each ten levels is a tier with a plain sentence. Draft for hiking (numbers are
starting points to argue about, not researched standards):

| Level | You can |
|---|---|
| 1 | Walk 20 minutes on flat ground |
| 10 | Hike 5 km with 100 m of climbing |
| 20 | Hike 10 km with 300 m |
| 30 | Hike 15 km with 600 m |
| 40 | Hike 20 km with 1,000 m |
| 50 | Hike 25 km with 1,500 m in a day |
| 60 | Do that two days running with a pack |
| 70+ | Multi-day, high altitude, or technical ground |

For running, tiers can be 5K / 10K / half / marathon times. For strength, lifts as
a multiple of body weight. Sleep, nutrition, mind and community have **no honest
performance test**, so they would show only the plus.

### What proves a level

1. **A logged result**: a workout or form entry that meets the standard.
2. **An adventure done**: each adventure carries a minimum level; finishing it
   proves that level.
3. **A linked device** (later).

Integrity: show how each level was proven (self-reported, adventure, device).
A level needs a result from the last 12 months; after that it is marked "last
proven Mar 2026" instead of dropping.

### How parts feed the whole

- A part's level = your **best** discipline in it. A strong rower has strong
  aerobic endurance without also running.
- An area's level = the **average** of its parts, so it rewards being rounded.
  Untested parts are left out and shown as "3 of 6 tested".
- The plus counts a week once, however many parts were active (built this way).

## 4. XP

Recommendation: drop XP from baseline skills. Keep it only for personal skills
with no standard (knitting, charisma) until the owner writes their own tiers.
Today XP still drives the tag and adventure levels further down /levels.

## 5. Making it engaging without cheapening it

- **Next unlock**: "2 levels until Flattop Mountain." The adventure is the reward.
- **Skill checks**: a planned test day every 6–8 weeks, as a real activity.
- **Personal bests** in the reviews.
- **Adventure gear-up**: pick a target adventure, see which parts are short.
- Avoid daily-login rewards, random loot, and leaderboards across strangers:
  they reward opening the app or lying, not getting better.

## 6. Linking other apps (checked Dec 2026; re-check before building)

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

## To decide

1. Are these the right five areas and six fitness parts?
2. Absolute levels with age-graded as a side note, or age-graded levels?
3. Is self-reported proof enough if it is labelled, or must some tiers need more?
4. Drop XP from baseline skills?
5. Which discipline gets standards first? Recommendation: hiking, since it links
   straight to adventures.
