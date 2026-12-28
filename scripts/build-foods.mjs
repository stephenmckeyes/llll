// Builds lib/data/foods.json from scripts/data/foods.txt and two public databases,
// saved from their services into one folder:
//   p1.json, p2.json…  USDA FoodData Central, SR Legacy (public domain): /foods/list pages
//   cnf/<code>.json    Canadian Nutrient File, Health Canada (Open Government Licence -
//                      Canada): /nutrientamount/?type=json&id=<code>, no key needed
//   node scripts/build-foods.mjs <folder>
import fs from "node:fs";
import path from "node:path";

const NUMBERS = [208, 203, 205, 204, 291, 606, "sugar", 307, 320, 401, 328, 323, 430, 404, 405, 406, 415, 435, 418, 421, 301, 303, 304, 306, 309];
const dir = process.argv[2];
const byName = new Map();
for (const f of fs.readdirSync(dir).filter((x) => /^p\d+\.json$/.test(x)))
  for (const x of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))) byName.set(x.description.toLowerCase(), x);

/** A Canadian food, with the few nutrient numbers that differ from USDA's. */
function canadian(code) {
  const file = path.join(dir, "cnf", `${code}.json`);
  if (!fs.existsSync(file)) return null;
  const n = Object.fromEntries(JSON.parse(fs.readFileSync(file, "utf8")).map((a) => [a.nutrient_name_id, a.nutrient_value]));
  return { ...n, 320: n[814], 328: n[339], 435: n[815], 421: n[862] };
}

const rows = [], missing = [], gaps = [], keys = new Set();
for (const line of fs.readFileSync(new URL("./data/foods.txt", import.meta.url), "utf8").split(/\r?\n/)) {
  if (!line || line.startsWith("#")) continue;
  const [name, usda, portions, added] = line.split("|").map((s) => s.trim());
  const cnf = usda.match(/^cnf (\d+)/);
  const x = cnf ? null : byName.get(usda.toLowerCase());
  const n = cnf ? canadian(cnf[1]) : x && Object.fromEntries(x.foodNutrients.map((a) => [a.number, a.amount]));
  if (!n) { missing.push(`${name} | ${usda}`); continue; }
  if (n["435"] === undefined) n["435"] = n["417"];
  n.sugar = added ? (n["269"] ?? 0) * Number(added) : 0;
  const lacks = NUMBERS.filter((k) => n[k] === undefined || n[k] === null);
  if (lacks.length) gaps.push(`${name}: ${lacks.join(" ")}`);
  const key = name.toLowerCase().replace(/%/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (keys.has(key)) throw new Error(`Two foods are called ${key}`);
  keys.add(key);
  rows.push([key, name, NUMBERS.map((k) => Number(Number(n[k] ?? 0).toPrecision(3))),
    portions.split(";").flatMap((p) => { const [l, g] = p.split("="); return [l.trim(), Number(g)]; })]);
}
fs.mkdirSync("lib/data", { recursive: true });
fs.writeFileSync("lib/data/foods.json", `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
console.log(`${rows.length} foods, ${missing.length} not found\n${missing.join("\n")}\n--- missing amounts, counted as 0\n${gaps.join("\n")}`);
