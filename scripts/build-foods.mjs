// Builds lib/data/foods.json from scripts/data/foods.txt and USDA FoodData Central
// (SR Legacy, public domain), saved as pages of its /foods/list service:
//   node scripts/build-foods.mjs <folder with p1.json, p2.json…>
import fs from "node:fs";
import path from "node:path";

const NUMBERS = [208, 203, 205, 204, 291, 606, "sugar", 307, 320, 401, 328, 323, 430, 404, 405, 406, 415, 435, 418, 421, 301, 303, 304, 306, 309];
const dir = process.argv[2];
const byName = new Map();
for (const f of fs.readdirSync(dir).filter((x) => /^p\d+\.json$/.test(x)))
  for (const x of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))) byName.set(x.description.toLowerCase(), x);

const rows = [], missing = [], gaps = [], keys = new Set();
for (const line of fs.readFileSync(new URL("./data/foods.txt", import.meta.url), "utf8").split(/\r?\n/)) {
  if (!line || line.startsWith("#")) continue;
  const [name, usda, portions, added] = line.split("|").map((s) => s.trim());
  const x = byName.get(usda.toLowerCase());
  if (!x) { missing.push(`${name} | ${usda}`); continue; }
  const n = Object.fromEntries(x.foodNutrients.map((a) => [a.number, a.amount]));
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
