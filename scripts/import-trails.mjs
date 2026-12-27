// Adds measured trails (scripts/data/*.json) to Adventures as PENDING drafts for an
// admin to approve. Safe to run again: a draft or adventure with the same name
// within ~2 km is skipped.   node scripts/import-trails.mjs scripts/data/x.json [--dry]
import fs from "fs";
import postgres from "postgres";

const [file, dry] = process.argv.slice(2);
const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => {
    const i = l.indexOf("=");
    return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, "")];
  })
);
const MI = 1.609344;
const ft = (m) => (Math.round((m * 3.28084) / 50) * 50).toLocaleString("en-US");

export function draft(t) {
  const effort = t.km + t.gainM / 100;
  const upPerKm = t.gainM / (t.mode === "rt" ? t.km / 2 : t.km);
  const skill =
    upPerKm > 150 || effort > 34 ? "advanced" : upPerKm > 80 || effort > 15 ? "intermediate" : "beginner";
  const minutes = t.days
    ? t.days * 1440
    : Math.max(30, Math.round(((t.cat === "bike" ? t.km / 14 : effort / 4.2) * 60) / 30) * 30);
  const shape =
    t.mode === "loop" ? "A loop" : t.mode === "ow" ? "One way" : "Out and back";
  return {
    name: t.name,
    category: t.cat,
    location_label: t.place,
    lat: t.lat,
    lng: t.lng,
    skill_level: skill,
    distance_km: t.km,
    elevation_gain_m: t.gainM,
    est_duration_minutes: minutes,
    description: `${shape}, ${(t.km / MI).toFixed(1)} miles in total with about ${ft(t.gainM)} ft of climbing.${
      t.highFt ? ` High point about ${t.highFt.toLocaleString("en-US")} ft.` : ""
    }`,
    other_info:
      "Distance and climb were measured from public maps (USGS, trails from " +
      (t.src.some((s) => /Forest/.test(s)) ? "the US Forest Service" : "Alaska State Parks") +
      "), not walked, so allow about 10% either way. The skill rating and time come from size and steepness only. Check access and conditions before you go.",
  };
}

const rows = JSON.parse(fs.readFileSync(file, "utf8")).map(draft);
if (dry) {
  for (const r of rows)
    console.log(r.name, "|", (r.distance_km / MI).toFixed(1), "mi |", ft(r.elevation_gain_m), "ft |", r.skill_level, "|", r.est_duration_minutes / 60, "h");
} else {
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
