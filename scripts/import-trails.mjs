// Adds measured trails (scripts/data/*.json) to Adventures as PENDING drafts for an
// admin to approve. Safe to run again: a draft or adventure with the same name
// within ~2 km is skipped.   node scripts/import-trails.mjs scripts/data/x.json [--dry]
// Files come from scripts/measure-trails.mjs. `note` is an optional extra sentence.
// Drop zones (cat "skydive") are a name, a place and a website instead.
// Ski areas, surf spots and rivers (scripts/data/skill-places.json) have a rating from
// 1 to 5 (lib/domain/steps.ts) and where it came from.
// `official` marks one taken from a park's own page instead: gainM null = not listed.
// Races, swims, ski routes and climbs (scripts/data/more-types.json) use published figures:
// each of their `sources` has a name and a url. tests/adventure-drafts.test.ts checks that file.
import fs from "fs";
import { pathToFileURL } from "url";
import postgres from "postgres";

const MI = 1.609344;
const ft = (m) => (Math.round((m * 3.28084) / 50) * 50).toLocaleString("en-US");

// Who mapped the trail, in plain words.
const CREDIT = [
  [/OpenStreetMap/i, "OpenStreetMap contributors"],
  [/Forest Service|USFS/i, "the US Forest Service"],
  [/National Park Service|NPS/i, "the National Park Service"],
];
function credit(src) {
  const names = src.map((s) => CREDIT.find(([re]) => re.test(s))?.[1] ?? s).filter(Boolean);
  return [...new Set(names)].join(" and ");
}
// Hours: hiking 4.2 effort km/h, running about twice that, cycling 14 km/h.
// Skiing an easy 8 km/h, swimming 2:30 per 100 m.
const PACE = {
  bike: (t) => t.km / 14,
  run: (t) => (t.km + t.gainM / 100) / 8.5,
  ski: (t) => (t.km + t.gainM / 100) / 8,
  swim: (t) => t.km / 2.4,
};
const halfHours = (hours) => Math.max(30, Math.round((hours * 60) / 30) * 30);
const names = (sources) => [...new Set(sources.map((s) => s.name ?? s))].join(" and ");
const links = (sources) => sources.filter((s) => s.url).map((s) => `\n${s.url}`).join("");

// Where someone can jump (scripts/data/dropzones.json): nothing to measure, so its own website has the details.
const dropZone = (t) => ({
  name: t.name,
  category: "skydive",
  location_label: t.place,
  lat: t.lat,
  lng: t.lng,
  skill_level: "beginner",
  description:
    "A place to skydive. First time? You jump strapped to an instructor (a tandem jump), or take a first-jump course where they offer one. Already licensed? Bring your license and logbook.",
  other_info: `Prices, opening days, and age and weight limits are on its website: https://${t.site}\nCheck it's open before you travel: many close for winter and stay on the ground in wind or low cloud.`,
});

// Rated places: nothing measured, so the entry says who rated it and what can change it.
const HOW = {
  downhill: (t) =>
    `The runs and drop are from Wikipedia and shift a little each year. Snow, hours, tickets, lessons and rentals are on its website: https://${t.site}`,
  surf: () => "The rating is for an ordinary day. Wind, tide and swell change it, so check the forecast and ask locally before you paddle out.",
  paddle: () =>
    "The class is for normal water levels and for steering your own boat. High or cold water makes it harder. Check the level that day and never go alone.",
};
const rated = (t) => ({
  name: t.name,
  category: t.cat,
  location_label: t.place,
  lat: t.lat,
  lng: t.lng,
  skill_level: "beginner",
  skill_min: t.min,
  skill_max: t.max,
  gear: t.gear ?? null,
  equipment: t.equipment ?? [],
  distance_km: t.miles ? Math.round(t.miles * MI * 100) / 100 : null,
  // Only the river trips people camp on.
  est_duration_minutes: t.days ? t.days * 1440 : null,
  description:
    t.about ?? `A ski area with about ${t.dropFt.toLocaleString("en-US")} ft from top to bottom. Its runs: ${t.runs}.`,
  other_info: `${t.sources ? `Based on what ${names(t.sources)} ${t.sources.length > 1 || /parks$/i.test(names(t.sources)) ? "say" : "says"} about it. ` : ""}${HOW[t.cat](t)}${links(t.sources ?? [])}`,
});

// How much of a day out it is: distance plus climbing, in km.
function skillOf(t) {
  const effort = t.km + t.gainM / 100;
  // A mile by bike is far less work than one on foot.
  const hard = t.cat === "bike" ? effort / 3 : effort;
  // Out and back or a loop: about half of it goes up.
  const upPerKm = t.gainM / (t.mode === "ow" ? t.km : t.km / 2);
  // Steep but over within the hour isn't advanced.
  return (upPerKm > 150 && hard > 6) || hard > 34 ? "advanced" : upPerKm > 80 || hard > 15 ? "intermediate" : "beginner";
}

// Races, swims, ski routes and climbs: the figures are someone else's, so the entry says whose.
// A race is nobody's first outing, so only a ski route marked `easy` is for beginners.
const raceSkill = (t) => {
  const skill = skillOf(t);
  return t.easy ? "beginner" : t.hard ? "advanced" : skill === "beginner" ? "intermediate" : skill;
};
const LISTED = {
  run: { skill: raceSkill, check: "Check the date, entry and course before you plan around it." },
  ski: { skill: raceSkill, check: "Check the snow and grooming that day." },
  // Open water is never a first swim.
  swim: { skill: (t) => (t.km > 5 ? "advanced" : "intermediate"), check: "Check the date, water and rules, and never swim open water alone." },
  climb: {
    skill: (t) => (parseInt(t.grade.slice(2)) <= (t.style === "sport" ? 9 : 7) ? "intermediate" : "advanced"),
    check: "Grades are other climbers' opinion. Check access, closures and the way down, and go with someone who knows the gear.",
  },
};
const listed = (t) => {
  const { skill, check } = LISTED[t.cat];
  const what =
    t.cat === "climb"
      ? "The grade and height are"
      : t.gainM === null
        ? "The distance is"
        : "The distance and climb are";
  // With a current behind you, or deep in the backcountry (`hard`), the pace says nothing.
  const timed = t.cat !== "climb" && !t.current && !t.hard;
  return {
    name: t.name,
    category: t.cat,
    location_label: t.place,
    lat: t.lat,
    lng: t.lng,
    skill_level: skill(t),
    distance_km: t.km ?? null,
    elevation_gain_m: t.gainM ?? null,
    est_duration_minutes: timed ? halfHours(PACE[t.cat](t)) : null,
    climb_grade: t.grade ?? null,
    gear: t.gear ?? null,
    description: t.about,
    other_info: `${what} from ${names(t.sources)}${
      t.gainM === null && t.cat !== "swim" ? "; the climb isn't listed" : ""
    }.${timed ? " The time comes from size only." : ""} ${t.race && t.cat === "ski" ? "Check the race date and course too. " : ""}${check}${links(t.sources)}`,
  };
};

// Organized races and triathlons (scripts/data/races.json): the organizer's own page (`site`) is
// where the distances and the next date (`on`) come from, and what the app links to.
const race = (t) => {
  const tri = t.cat === "triathlon";
  const long = tri ? t.races.some((r) => r === "tri_half" || r === "tri_full") : t.km > 30;
  return {
    name: t.name,
    category: t.cat,
    location_label: t.place,
    lat: t.lat,
    lng: t.lng,
    skill_level: t.easy ? "beginner" : t.hard || long ? "advanced" : "intermediate",
    distance_km: t.km ?? null,
    elevation_gain_m: t.gainM ?? null,
    // Nobody runs 50 miles or more at an everyday pace, and a triathlon is three sports.
    est_duration_minutes: tri || t.hard ? null : halfHours(t.km / 8.5),
    description: t.about,
    other_info: `The distances${t.on ? " and the date" : ""} come from the race's own website.${
      t.weekend ? ` The organizers give ${t.weekend}, so check which day yours is.` : ""
    } Check the date, entry and course there before you plan around it.`,
    event_url: t.site,
    event_on: t.on ?? null,
    races: t.races,
  };
};

/** One entry as a row of `adventures`. @returns {Record<string, any>} */
export function draft(t) {
  if (t.cat === "skydive") return dropZone(t);
  if (t.site) return race(t);
  if (t.min) return rated(t);
  if (t.sources) return listed(t);
  const minutes = t.days ? t.days * 1440 : halfHours(PACE[t.cat]?.(t) ?? (t.km + t.gainM / 100) / 4.2);
  const shape =
    t.mode === "loop" ? "A loop" : t.mode === "ow" ? "One way" : "Out and back";
  return {
    name: t.name,
    category: t.cat,
    location_label: t.place,
    lat: t.lat,
    lng: t.lng,
    skill_level: skillOf(t),
    distance_km: t.km,
    elevation_gain_m: t.gainM,
    est_duration_minutes: minutes,
    description: `${shape}, ${(t.km / MI).toFixed(1)} miles in total${
      t.gainM === null ? "." : t.gainM < 15 ? ", almost flat." : ` with about ${ft(t.gainM)} ft of climbing.`
    }${
      t.highFt ? ` High point about ${t.highFt.toLocaleString("en-US")} ft.` : ""
    }${t.note ? ` ${t.note}` : ""}`,
    other_info: t.official
      ? `The distance is from ${t.official}; the climb isn't listed. The time comes from distance only. Check access and conditions before you go.`
      : "Distance and climb were measured from public maps (elevation from USGS, trail from " +
      credit(t.src) +
      "), not walked, so allow about 10% either way. The time comes from size and steepness only. Check access and conditions before you go.",
  };
}

async function main() {
  const [file, dry] = process.argv.slice(2);
  const rows = JSON.parse(fs.readFileSync(file, "utf8")).map(draft);
  if (dry) {
    for (const r of rows)
      if (r.skill_min) console.log(r.category, r.skill_min, r.skill_max, "|", r.name, "|", r.location_label, "|", r.description, "|", r.other_info);
      else if (r.climb_grade) console.log(r.name, "|", r.location_label, "|", r.climb_grade, "|", r.skill_level, "|", r.description);
      else if (r.category === "skydive") console.log(r.name, "|", r.location_label, "|", r.lat, r.lng);
      else if (r.event_url) console.log(r.name, "|", r.location_label, "|", r.races.join(" "), "|", r.event_on ?? "no date", "|", r.skill_level, "|", r.event_url);
      else console.log(r.name, "|", (r.distance_km / MI).toFixed(1), "mi |", r.elevation_gain_m === null ? "?" : ft(r.elevation_gain_m), "ft |", r.skill_level, "|", r.est_duration_minutes / 60, "h");
  } else {
    const env = Object.fromEntries(
      fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, "")];
      })
    );
    const sql = postgres(env.DATABASE_URL || env.DIRECT_URL, { prepare: false, max: 1, ssl: "require" });
    let added = 0;
    await sql.begin(async (q) => {
      for (const r of rows) {
        const had = await q`select 1 from adventures where lower(name) = lower(${r.name})
          and abs(lat - ${r.lat}) < 0.02 and abs(lng - ${r.lng}) < 0.04`;
        if (had.length) continue;
        await q`insert into adventures ${q({ ...r, status: "pending" })}`;
        added++;
      }
    });
    const [{ n }] = await sql`select count(*)::int n from adventures where status = 'pending' and created_by is null`;
    console.log(`added ${added}, skipped ${rows.length - added}; ${n} drafts waiting`);
    await sql.end();
  }
}

// Only when run as a script: the test imports `draft`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
