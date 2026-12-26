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

## Proposed, waiting for a yes

- **Number plus meaning**: "Aerobic 52: 9:30 a mile for an hour". Each level is
  defined by a result, so the next level is always a concrete target.
- Name the second half **Experience**: for running it is mostly legs used to the
  miles, for skiing mostly technique. Fade speed is set per sport.
- **Running has four parts, each with its own level, and no overall level**: Sprint
  (to 200 m, power), Speed endurance (400–800 m, anaerobic), Distance (mile to
  marathon, aerobic), Ultra (beyond). Favoriting a part is how you pick a target, so
  nothing is recalculated per goal.
- **Hiking & backpacking is one skill** with a pack weight field (blank = 0). Running
  is separate; they share the engine.
- Only these two skills at first. A skill is split only when its parts need
  different training.

## Shared anchors (draft; set before any ladder)

| Level | Meaning in any skill or ability |
|---|---|
| 1 | First time |
| 25 | Comfortable beginner |
| 50 | Well-trained amateur |
| 75 | Among the best locally |
| 99 | World class |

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
