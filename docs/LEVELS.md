# Levels: plan

## Decided (Dec 25, 2026)

- **One kind of level**, objective and the same for everyone. No age grading.
- **No XP, no consistency score, no personal (tag) skills** for now. Streaks cover
  consistency. All three were built and then removed from the app; the columns
  `tags.counts_as_skill` and `tags.skill_key` and their functions are still in
  the database, unused.
- Every level points to a **real activity or adventure you can complete**.
- **Self-reported.** Mission isn't a large-scale competition.

## Proposed areas (not agreed yet)

Test for including something: *could someone watching say whether you did it?*

| Area | Parts | What proves a level |
|---|---|---|
| Fitness | Endurance, strength, speed and power, mobility and balance | Distances, times, lifts, holds |
| Outdoors | Hiking, navigation, camping, climbing, water, snow | Adventures; climbing and whitewater already have grades |
| Practical | Cooking, first aid, repair, money | Things made, fixed or certified |
| Mind | Learning, languages, creating, focus | Works finished, exams, retreats |
| Community | Hosting, volunteering, leading, teaching | Events run, hours given |

- **Sleep and nutrition leave Levels.** They are daily habits with nothing to
  finish; streaks and goals suit them. Cooking takes nutrition's place.
- **Muscle building** folds into strength: size can't be shown by completing something.
- **Anaerobic endurance** folds into speed and power.

## Hiking ladder, draft (numbers are starting points, not researched standards)

| Level | You have |
|---|---|
| 1 | Walked 20 minutes |
| 10 | Hiked 5 km with 100 m of climbing |
| 20 | Hiked 10 km with 300 m |
| 30 | Hiked 15 km with 600 m |
| 40 | Hiked 20 km with 1,000 m |
| 50 | Hiked 25 km with 1,500 m in a day |
| 60 | Done that two days running with a pack |
| 70+ | Multi-day, high altitude or technical ground |

An adventure with a distance and climb can be placed on this ladder automatically.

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

## To decide

1. The areas above: right five?
2. Which ladder first? Recommendation: hiking.
3. Does an area show its best part, or an average of its parts?
