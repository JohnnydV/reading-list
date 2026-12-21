// Turns Natural Earth country shapes (world-atlas countries-110m.json, TopoJSON, public domain) into the
// compact SVG paths the World map tile uses: app/data/world-map.json = {w,h,c:{country:"path",…}}.
// Equal Earth projection (areas stay true), Antarctica left out. Country names follow the app's names.
//   node tools/make-world-map.mjs <countries-110m.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const topo = JSON.parse(readFileSync(process.argv[2], "utf8"));
const NAME = { "United States of America": "United States", "Bosnia and Herz.": "Bosnia and Herzegovina",
  "Central African Rep.": "Central African Republic", "Dem. Rep. Congo": "Democratic Republic of the Congo",
  "Congo": "Republic of the Congo", "Dominican Rep.": "Dominican Republic", "Eq. Guinea": "Equatorial Guinea",
  "Falkland Is.": "Falkland Islands", "Fr. S. Antarctic Lands": "French Southern Territories", "Macedonia": "North Macedonia",
  "S. Sudan": "South Sudan", "Solomon Is.": "Solomon Islands", "W. Sahara": "Western Sahara", "eSwatini": "Eswatini",
  "N. Cyprus": "Cyprus", "Somaliland": "Somalia", "Côte d'Ivoire": "Ivory Coast" };
const SKIP = new Set(["Antarctica"]);
// decode arcs (quantized, delta-encoded)
const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
const arcs = topo.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
// Equal Earth
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
function proj([lon, lat]) {
  const l = lon * Math.PI / 180, p = lat * Math.PI / 180, t = Math.asin(M * Math.sin(p)), t2 = t * t, t6 = t2 * t2 * t2;
  return [l * Math.cos(t) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2))), t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))];
}
const ring = idx => { const pts = []; idx.forEach((i, k) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; pts.push(...(k ? a.slice(1) : a)); }); return pts; };
// A ring that crosses the date line (eastern Russia, Fiji) would draw a line across the map: pin its far side to the edge.
const unwrap = pts => {
  if (!pts.some((p, i) => i && Math.abs(p[0] - pts[i - 1][0]) > 180)) return pts;
  const east = pts.filter(p => p[0] > 0).length >= pts.length / 2;
  return pts.map(([x, y]) => [east ? (x < 0 ? 180 : x) : (x > 0 ? -180 : x), y]);
};
const polys = [];
for (const g of topo.objects.countries.geometries) {
  const name = g.properties.name; if (SKIP.has(name) || !g.arcs) continue;
  const rings = g.type === "Polygon" ? g.arcs : g.arcs.flat();
  polys.push({ name: NAME[name] || name, rings: rings.map(r => unwrap(ring(r)).map(proj)) });
}
// fit to width W
const W = 1000, all = polys.flatMap(p => p.rings.flat());
const minX = Math.min(...all.map(p => p[0])), maxX = Math.max(...all.map(p => p[0]));
const minY = Math.min(...all.map(p => p[1])), maxY = Math.max(...all.map(p => p[1]));
const k = W / (maxX - minX), H = Math.round((maxY - minY) * k);
const out = {};
for (const p of polys) {
  let d = "";
  for (const r of p.rings) {
    let px = 0, py = 0, s = "";
    r.forEach(([x, y], i) => {
      const X = Math.round((x - minX) * k * 2) / 2, Y = Math.round((maxY - y) * k * 2) / 2;   // half-pixel precision
      if (i === 0) s += `M${X} ${Y}`; else { const dx = X - px, dy = Y - py; if (!dx && !dy) return; s += `l${dx} ${dy}`; }
      px = X; py = Y;
    });
    d += s.replace(/l(-?[\d.]+) (-?[\d.]+)/g, (m, a, b) => `l${a}${b.startsWith("-") ? "" : " "}${b}`) + "z";
  }
  out[p.name] = (out[p.name] || "") + d;
}
writeFileSync(join(ROOT, "app/data/world-map.json"), JSON.stringify({ w: W, h: H, c: out }));
console.log(`${Object.keys(out).length} countries, ${W}×${H}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
