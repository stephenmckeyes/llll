// Measures outings on public maps, for scripts/import-trails.mjs.
//   node scripts/measure-trails.mjs scripts/data/specs/x.json scripts/data/x.json
// A spec: { name, place, cat, mode: rt | loop | ow, via: [[lat, lng], …], on: ["trail name", …],
//           miles, feet }   (miles and feet = the published totals, to check against)
// Trails: USGS National Map (public domain). Elevation: USGS 3DEP. The route is the
// shortest one along mapped trails through the points; `on` names are preferred. The
// last point can be "far": the furthest the named trails go from the start (a trail's
// end, or halfway round a loop).
// `from` picks another official map (public domain): "usfs" (Forest Service), "shen"
// (Shenandoah) or "grsm" (Great Smoky Mountains).
// With `osm: true` the trails come from OpenStreetMap (ODbL, credit it), which also has
// city and state parks; a point can then be the name of a summit, falls or arch.
// On the official maps a point can also be an official place name (USGS GNIS: a summit,
// falls, arch…), looked up near the first point. `flip: true` = the points run from the
// destination back to the trailhead, for when only the destination is known exactly.
// `feet: null` = no published climb to check. A third argument of `osm` or
// `usgs` does only those; anything else picks by name. Downloads are cached for a day.
// Anything more than 15% off the published distance or 30% off the climb is printed
// as CHECK and left out of the result.
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path_ from "path";

const [specFile, outFile, only] = process.argv.slice(2);
const part = only === "osm" || only === "usgs" ? only : null;
const specs = JSON.parse(fs.readFileSync(specFile, "utf8")).filter((s) =>
  part ? (part === "osm") === !!s.osm : !only || s.name.includes(only)
);
const CACHE = path_.join(os.tmpdir(), "trail-cache");
fs.mkdirSync(CACHE, { recursive: true });
// A volunteer-run server (https://overpass.private.coffee). Its fair use rules: one request
// at a time, spaced out, and never straight back after a busy answer. So a busy answer
// waits minutes, and a second one ends the run. Don't switch servers to get round it.
const OSM = "https://overpass.private.coffee/api/interpreter";
const OSM_GAP = 20_000, OSM_BUSY = 180_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let osmLast = 0, osmStopped = false;
const TRAILS = "https://partnerships.nationalmap.gov/arcgis/rest/services/USGSTrails/MapServer/0/query";
const OFFICIAL = {
  usfs: { src: "U.S. Forest Service", name: "trail_name", urls: ["https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_TrailNFSPublish_01/MapServer/0/query"] },
  grsm: { src: "National Park Service", name: "TRAILNAME", urls: ["https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/GRSM_TRAILS/FeatureServer/0/query"] },
  shen: {
    src: "National Park Service", name: (a) => a.MAPLABEL ?? "Appalachian Trail",
    urls: ["SHEN_TRANS_BACK_TRAIL_ln_view", "SHEN_TRANS_AppalachianTrail"].map(
      (n, i) => `https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/${n}/FeatureServer/${i ? 0 : 85}/query`
    ),
  },
};
const DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples";
const R = 6371008.8, rad = Math.PI / 180;
const dist = (a, b) => {
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
async function call(url, body) {
  const shared = url === OSM;
  const file = path_.join(CACHE, crypto.createHash("sha1").update(JSON.stringify([url, body])).digest("hex"));
  if (fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < 864e5) return JSON.parse(fs.readFileSync(file, "utf8"));
  for (let i = 0; ; i++) {
    if (shared) {
      if (osmStopped) throw Error("stopped: the map server is busy, try again later");
      await wait(Math.max(0, osmLast + OSM_GAP - Date.now()));
    }
    let busy = 0;
    try {
      const r = await fetch(url, {
        method: "POST", body: new URLSearchParams(body), signal: AbortSignal.timeout(shared ? 90000 : 45000),
        headers: { "User-Agent": "trail-measure/1.0" },
      });
      if (shared && (r.status === 429 || r.status >= 500))
        busy = Math.max(OSM_BUSY, 1000 * (Number(r.headers.get("retry-after")) || 0));
      if (!r.ok) throw Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.error) throw Error(JSON.stringify(j.error).slice(0, 120));
      fs.writeFileSync(file, JSON.stringify(j));
      return j;
    } catch (e) {
      if (shared) {
        if (i === 1 || !busy) {
          osmStopped = true;
          throw e;
        }
        await wait(busy);
      } else {
        if (i === 3) throw e;
        await wait(1500 * (i + 1));
      }
    } finally {
      if (shared) osmLast = Date.now();
    }
  }
}
const placeName = (n) => new RegExp(`^${n}$`, "i");
const osmBox = (s) => {
  const via = s.via.filter(Array.isArray), m = (s.reach ?? 0.018) + 0;
  const la = via.map((p) => p[0]), ln = via.map((p) => p[1]);
  return [Math.min(...la) - m, Math.min(...ln) - m, Math.max(...la) + m, Math.max(...ln) + m];
};
const osmNames = (s) => s.via.filter((p) => typeof p === "string" && p !== "far");
// Six areas to a request and one request at a time: the public server is shared.
const osmData = new Map();
async function fetchOsm(list) {
  for (let i = 0; i < list.length; i += 6) {
    const group = list.slice(i, i + 6);
    let q = "";
    for (const s of group) {
      const box = osmBox(s).map((x) => x.toFixed(4)).join(",");
      q += `way[highway~"^(path|footway|cycleway|track|steps|pedestrian|bridleway|service|residential|unclassified|tertiary)$"](${box});`;
      for (const n of osmNames(s)) q += `nwr[name~"^${n}$",i][!highway](${box});`;
    }
    const j = await call(OSM, { data: `[out:json][timeout:40];(${q});out tags center geom;` }).catch((e) => ({ elements: [], why: e.message }));
    for (const s of group) osmData.set(s.name, j);
    console.error(`map ${Math.min(i + 6, list.length)}/${list.length}${j.why ? ` ${j.why}` : ""}`);
  }
}
function osmPieces(s) {
  const [a, b, c, d] = osmBox(s), names = osmNames(s), j = osmData.get(s.name);
  if (j.why) throw Error(j.why);
  const inside = (p) => p.lat >= a && p.lat <= c && p.lon >= b && p.lon <= d;
  const places = new Map();
  const segs = [];
  for (const e of j.elements) {
    if (e.geometry && e.tags?.highway && !e.geometry.some(inside)) continue;
    if (e.geometry && e.tags?.highway)
      segs.push({ name: e.tags.name ?? "", alt: `${e.tags.alt_name ?? ""} ${e.tags.ref ?? ""}`, src: "OpenStreetMap", pts: e.geometry.map((p) => [p.lat, p.lon]) });
    else {
      const n = names.find((x) => placeName(x).test(e.tags?.name ?? ""));
      const box = e.bounds && { lat: (e.bounds.minlat + e.bounds.maxlat) / 2, lon: (e.bounds.minlon + e.bounds.maxlon) / 2 };
      const p = e.type === "node" ? e : (e.center ?? box);
      if (n && p && inside(p) && (!places.has(n) || e.type === "node")) places.set(n, [p.lat, p.lon]);
    }
  }
  return { segs, places };
}
async function pieces(points, reach, from) {
  const via = points.filter(Array.isArray);
  const la = via.map((p) => p[0]), ln = via.map((p) => p[1]), m = reach ?? 0.018;
  const box = [Math.min(...ln) - m, Math.min(...la) - m, Math.max(...ln) + m, Math.max(...la) + m].join(",");
  const out = [];
  if (from) {
    const o = OFFICIAL[from];
    for (const url of o.urls) {
      const j = await call(url, {
        f: "json", where: "1=1", geometry: box, geometryType: "esriGeometryEnvelope", inSR: 4326, outSR: 4326, outFields: "*", returnGeometry: true,
      });
      for (const f of j.features ?? []) {
        const name = typeof o.name === "string" ? f.attributes[o.name] : o.name(f.attributes);
        for (const p of f.geometry?.paths ?? []) out.push({ name: name ?? "", alt: "", src: o.src, pts: p.map(([x, y]) => [y, x]) });
      }
    }
    return out;
  }
  for (let offset = 0; ; offset += 2000) {
    const j = await call(TRAILS, {
      f: "json", where: "1=1", geometry: box, geometryType: "esriGeometryEnvelope", inSR: 4326, outSR: 4326,
      outFields: "name,namealternate,sourceoriginator", returnGeometry: true, resultOffset: offset, resultRecordCount: 2000,
    });
    for (const f of j.features ?? [])
      for (const p of f.geometry?.paths ?? [])
        out.push({ name: f.attributes.name ?? "", alt: f.attributes.namealternate ?? "", src: f.attributes.sourceoriginator ?? "", pts: p.map(([x, y]) => [y, x]) });
    if (!j.exceededTransferLimit) return out;
  }
}
// Vertices within 3 m are the same place. The ends of a piece also join whatever lies
// within 45 m, because different maps don't quite meet. (Joining everything that
// close would cut the corners off switchbacks.)
function graph(segs, on, join = 45) {
  const cell = 0.00003, nodes = [], grid = new Map(), adj = [], ends = [];
  const node = (p) => {
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const n of grid.get(`${cx + i},${cy + j}`) ?? []) if (dist(nodes[n].p, p) < 3) return n;
    nodes.push({ p, pref: false });
    adj.push([]);
    const k = `${cx},${cy}`;
    grid.set(k, [...(grid.get(k) ?? []), nodes.length - 1]);
    return nodes.length - 1;
  };
  for (const s of segs) {
    const pref = on.some((n) => `${s.name} ${s.alt}`.toLowerCase().includes(n.toLowerCase()));
    let prev = null, m = 0;
    for (let i = 0; i < s.pts.length; i++) {
      // Fill long straight gaps so trails crossing mid-segment can join.
      const from = i ? s.pts[i - 1] : s.pts[i], d = dist(from, s.pts[i]), n = Math.max(1, Math.ceil(d / 15));
      for (let k = i ? 1 : n; k <= n; k++) {
        const p = [from[0] + ((s.pts[i][0] - from[0]) * k) / n, from[1] + ((s.pts[i][1] - from[1]) * k) / n];
        const id = node(p);
        nodes[id].pref ||= pref;
        // Points under 3 m apart share a node; their length still counts.
        m += d / n;
        if (prev !== null && prev !== id) {
          adj[prev].push({ to: id, m, pref, s });
          adj[id].push({ to: prev, m, pref, s });
          m = 0;
        }
        if (i === 0 || (i === s.pts.length - 1 && k === n)) ends.push({ id, s, pref });
        prev = id;
      }
    }
  }
  const wide = new Map(), w = 0.0005, key = (p) => `${Math.floor(p[0] / w)},${Math.floor(p[1] / w)}`;
  nodes.forEach((n, i) => wide.set(key(n.p), [...(wide.get(key(n.p)) ?? []), i]));
  for (const e of ends) {
    const p = nodes[e.id].p, near = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const n of wide.get(`${Math.floor(p[0] / w) + i},${Math.floor(p[1] / w) + j}`) ?? []) {
        const d = dist(p, nodes[n].p);
        if (n !== e.id && d < join && !adj[n].some((x) => x.s === e.s)) near.push([d, n]);
      }
    // The closest spot on each other piece.
    const seen = new Set();
    for (const [m, n] of near.sort((a, b) => a[0] - b[0])) {
      const of = adj[n][0]?.s;
      if (seen.has(of)) continue;
      seen.add(of);
      const pref = e.pref && nodes[n].pref;
      adj[e.id].push({ to: n, m, pref, s: e.s });
      adj[n].push({ to: e.id, m, pref, s: e.s });
    }
  }
  return { nodes, adj };
}
function nearest(g, p, onlyPref) {
  let best = null, d = Infinity;
  g.nodes.forEach((n, i) => {
    if (onlyPref && !n.pref) return;
    const x = dist(n.p, p);
    if (x < d) [best, d] = [i, x];
  });
  return { i: best, d };
}
/** The node furthest from the start along the named trails. */
function furthest(g, a) {
  const d = new Map([[a, 0]]), queue = [a];
  while (queue.length) {
    const n = queue.shift();
    for (const e of g.adj[n]) {
      const x = d.get(n) + e.m;
      if (e.pref && x < (d.get(e.to) ?? Infinity) - 0.01) { d.set(e.to, x); queue.push(e.to); }
    }
  }
  return [...d].reduce((p, c) => (c[1] > p[1] ? c : p))[0];
}
function path(g, a, b, used, hasPref) {
  const cost = new Float64Array(g.nodes.length).fill(Infinity), back = new Array(g.nodes.length);
  const heap = [[0, a]];
  cost[a] = 0;
  while (heap.length) {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[i][0] <= heap[c][0]) break;
        [heap[i], heap[c]] = [heap[c], heap[i]];
        i = c;
      }
    }
    const [c, n] = top;
    if (n === b) break;
    if (c > cost[n]) continue;
    for (const e of g.adj[n]) {
      const k = n < e.to ? `${n}-${e.to}` : `${e.to}-${n}`;
      const nc = c + e.m * (hasPref && !e.pref ? 1.6 : 1) * (used.has(k) ? 4 : 1);
      if (nc < cost[e.to]) {
        cost[e.to] = nc;
        back[e.to] = { from: n, e, k };
        heap.push([nc, e.to]);
        for (let i = heap.length - 1; i; ) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          [heap[i], heap[p]] = [heap[p], heap[i]];
          i = p;
        }
      }
    }
  }
  if (a !== b && !back[b]) return null;
  const steps = [];
  for (let n = b; n !== a; n = back[n].from) steps.unshift({ ...back[n], to: n });
  return steps;
}
async function heights(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i += 400) {
    const chunk = pts.slice(i, i + 400);
    const j = await call(DEM, {
      f: "json", geometryType: "esriGeometryMultipoint", returnFirstValueOnly: true, interpolation: "RSP_BilinearInterpolation",
      geometry: JSON.stringify({ points: chunk.map(([a, b]) => [b, a]), spatialReference: { wkid: 4326 } }),
    });
    const v = new Array(chunk.length).fill(NaN);
    for (const s of j.samples ?? []) v[s.locationId] = Number(s.value);
    out.push(...v);
  }
  return out;
}
/** Points every `step` metres along a line. */
function every(line, step) {
  const out = [line[0]];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const d = dist(line[i - 1], line[i]);
    for (let at = step - carry; at < d; at += step)
      out.push([line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * at) / d, line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * at) / d]);
    carry = (carry + d) % step;
  }
  out.push(line[line.length - 1]);
  return out;
}
/** Climb with the map's small bumps (under 5 m) left out. */
function climb(h) {
  const s = h.map((_, i) => {
    const w = h.slice(Math.max(0, i - 2), i + 3);
    return w.reduce((a, b) => a + b, 0) / w.length;
  });
  let up = 0, down = 0, low = s[0], high = s[0], dir = 0;
  for (const x of s) {
    if (dir >= 0) {
      if (x > high) high = x;
      else if (high - x >= 5) { up += high - low; low = x; dir = -1; continue; }
    }
    if (dir <= 0) {
      if (x < low) low = x;
      else if (x - low >= 5) { down += high - low; high = x; dir = 1; }
    }
  }
  if (dir >= 0) up += high - low; else down += high - low;
  return { up, down };
}
const GNIS = "https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer";
const official = [];
/** Every official place the list names, in one request for each of the two layers. */
async function fetchPlaces(list) {
  const names = [...new Set(list.filter((s) => !s.osm).flatMap((s) => s.via.filter((p) => typeof p === "string" && p !== "far")))];
  if (!names.length) return;
  const where = `gaz_name IN (${names.map((n) => `'${n.replace(/'/g, "''")}'`).join(",")})`;
  for (const layer of [5, 7]) {
    const q = new URLSearchParams({ f: "json", where, outSR: 4326, outFields: "gaz_name", returnGeometry: true });
    const r = await fetch(`${GNIS}/${layer}/query?${q}`, { signal: AbortSignal.timeout(45000) });
    if (!r.ok) throw Error(`place names: HTTP ${r.status}`);
    for (const f of (await r.json()).features ?? []) {
      const p = f.geometry?.points?.[0] ?? [f.geometry?.x, f.geometry?.y];
      if (Number.isFinite(p[0])) official.push({ name: f.attributes.gaz_name, p: [p[1], p[0]] });
    }
  }
}
/** An official place by name: the one closest to `by`, within 25 km. */
const placeOf = (name, by) =>
  official.filter((x) => x.name === name && dist(x.p, by) < 25000).sort((a, b) => dist(a.p, by) - dist(b.p, by))[0]?.p;
async function measure(spec) {
  let s = spec;
  if (!s.osm && s.via.some((p) => typeof p === "string" && p !== "far")) {
    const by = s.via.find(Array.isArray);
    const via = s.via.map((p) => (typeof p === "string" && p !== "far" ? placeOf(p, by) : p));
    if (via.some((p) => !p)) return { why: `not an official place name: ${s.via.filter((_, i) => !via[i]).join(", ")}` };
    s = { ...s, via };
  }
  const osm = s.osm ? osmPieces(s) : null;
  const segs = osm?.segs ?? (await pieces(s.via, s.via.includes("far") ? 0.03 + (s.miles / 69) * 0.6 : undefined, s.from));
  const via = s.via.map((p) => (typeof p === "string" && p !== "far" ? osm?.places.get(p) : p));
  if (via.some((p) => !p)) return { why: `not on the map: ${s.via.filter((_, i) => !via[i]).join(", ")}` };
  if (!segs.length) return { why: "no trails mapped here" };
  const g = graph(segs, s.on ?? [], s.join);
  const hasPref = g.nodes.some((n) => n.pref);
  const named = [...new Set(segs.map((x) => x.name).filter(Boolean))];
  if (s.on?.length && !hasPref) return { why: `no trail called that; there are: ${named.slice(0, 14).join(" | ")}` };
  // On a map with roads, a start away from the named trails begins on the road to them.
  const snap = (p) => {
    const named = nearest(g, p, hasPref);
    if (!osm || named.d < 150) return named;
    const any = nearest(g, p, false);
    return any.d < named.d / 3 ? any : named;
  };
  const first = snap(s.via[0]);
  const at = via.map((p) => (p === "far" ? { i: furthest(g, first.i), d: 0 } : snap(p)));
  // `open`: a loop whose two ends meet at a parking lot, not on a mapped trail.
  if (s.mode === "loop" && !s.open) at.push(at[0]);
  const used = new Set(), line = [g.nodes[at[0].i].p], names = new Map(), src = new Set();
  let m = 0;
  for (let i = 1; i < at.length; i++) {
    const steps = path(g, at[i - 1].i, at[i].i, used, hasPref);
    if (!steps) return { why: `points ${i} and ${i + 1} don't connect; snaps ${at.map((x) => Math.round(x.d)).join(",")} m` };
    for (const x of steps) {
      used.add(x.k);
      m += x.e.m;
      line.push(g.nodes[x.to].p);
      names.set(x.e.s.name || "(unnamed)", (names.get(x.e.s.name || "(unnamed)") ?? 0) + x.e.m);
      if (x.e.s.src) src.add(x.e.s.src);
    }
  }
  if (m < 200) return { why: "too short" };
  const pts = every(line, Math.max(20, m / 1500));
  const h = (await heights(pts)).filter(Number.isFinite);
  if (h.length < pts.length * 0.95) return { why: "elevation missing" };
  const c = climb(h), rt = s.mode === "rt";
  return {
    km: +(((rt ? 2 : 1) * m) / 1000).toFixed(2), gainM: Math.round(rt ? c.up + c.down : c.up), highFt: Math.round(Math.max(...h) * 3.28084),
    start: s.flip ? line[line.length - 1] : line[0], snaps: at.map((x) => Math.round(x.d)), src: [...src],
    trails: [...names].filter(([, v]) => v > 40).sort((a, b) => b[1] - a[1]).map(([n]) => n),
  };
}
await fetchOsm(specs.filter((s) => s.osm));
await fetchPlaces(specs);
const good = [];
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < specs.length) {
    const s = specs[next++];
    let r;
    try { r = await measure(s); } catch (e) { r = { why: e.message }; }
    if (r.why) { console.log(`FAIL  ${s.name}: ${r.why}`); continue; }
    const mi = r.km / 1.609344, ft = r.gainM * 3.28084;
    // A start further off than 400 m only passes when both totals agree closely, which
    // means the trail's own end was found and the spec's point was the rough one.
    const close = Math.abs(mi / s.miles - 1) <= 0.08 && r.snaps[0] < 1500 &&
      (s.feet === null ? s.cat === "bike" : Math.abs(ft / s.feet - 1) <= 0.2);
    const ok = Math.abs(mi / s.miles - 1) <= 0.15 && (s.feet === null || Math.abs(ft / s.feet - 1) <= 0.3 || Math.abs(ft - s.feet) < 200) && (r.snaps[0] < 400 || close) && (s.osm || s.mode === "loop" || r.snaps.at(-1) < (close ? 1200 : 600));
    console.log(`${ok ? "ok   " : "CHECK"} ${s.name}: ${mi.toFixed(1)} mi (said ${s.miles}), ${Math.round(ft)} ft (said ${s.feet}), snaps ${r.snaps.join(",")} · ${r.trails.slice(0, 5).join(", ")}`);
    if (ok) good.push({ name: s.name, place: s.place, cat: s.cat ?? "hike", mode: s.mode, lat: +r.start[0].toFixed(5), lng: +r.start[1].toFixed(5), km: r.km, gainM: r.gainM, highFt: r.highFt, note: s.note, trails: r.trails, src: r.src });
  }
}));
good.sort((a, b) => a.name.localeCompare(b.name));
if (outFile && (part || !only)) fs.writeFileSync(part ? outFile.replace(".json", `.${part}.json`) : outFile, JSON.stringify(good, null, 1) + "\n");
console.log(`${good.length} of ${specs.length} agree with the published figures`);
