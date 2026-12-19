import { readFileSync } from "node:fs";
import { sql, placeFields,preview } from "./db";
type Entry = [number, string, string, number, number, number, string[]];
export type Location = { name: string; lat: number; lon: number };
export type Hit = Location & {
  detail: string;
  source: string;
  quality: number;
  code: string;
};
export function clean(v: string) {
  return v
    .normalize("NFC")
    .replace(/[\u200b-\u200f]/g, "")
    .replace(/\p{Script=Latin}/gu, (c) =>
      c.normalize("NFD").replace(/\p{Mark}/gu, ""),
    )
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
const aliases: Record<string, string[]> = {
  jaipur: ["जयपुर"],
  lucknow: ["लखनऊ"],
  agra: ["आगरा"],
  indore: ["इंदौर"],
  surat: ["सूरत"],
  bhopal: ["भोपाल"],
  ahmedabad: ["अहमदाबाद"],
  chandigarh: ["चंडीगढ़"],
  patna: ["पटना"],
  udaipur: ["उदयपुर"],
  nagpur: ["नागपुर"],
  jodhpur: ["जोधपुर"],
  kanpur: ["कानपुर"],
  nashik: ["नाशिक"],
  amritsar: ["अमृतसर"],
  lonavla: ["lonavala", "लोणावळा"],
  bengaluru: [
    "bangalore",
    "blr",
    "bengaluru",
    "बेंगलुरु",
    "बैंगलोर",
    "ಬೆಂಗಳೂರು",
    "ಬೆಂಗಳೂರಿ",
  ],
  mysuru: ["mysore", "मैसूर", "ಮೈಸೂರು", "ಮೈಸೂರಿ"],
  mumbai: ["bombay", "मुंबई"],
  kolkata: ["calcutta", "कोलकाता"],
  chennai: ["madras", "चेन्नई"],
  pune: ["poona", "पुणे"],
  hyderabad: ["हैदराबाद"],
  kochi: ["cochin"],
  varanasi: ["kashi", "banaras"],
  gurugram: ["gurgaon"],
  thiruvananthapuram: ["trivandrum"],
  delhi: ["दिल्ली", "dilli"],
  prayagraj: ["allahabad"],
  mangaluru: ["mangalore"],
  panaji: ["panjim"],
};
const cities = (
  JSON.parse(readFileSync("db/india.json", "utf8")) as Entry[]
).map(([id, name, state, lat, lon, pop, variants]) => {
  let key = clean(name);
  for (const [canonical, other] of Object.entries(aliases))
    if (pop > 40000 && [canonical, ...other].includes(key)) {
      key = canonical;
      name =
        key === "lonavla"
          ? "Lonavala"
          : canonical[0].toUpperCase() + canonical.slice(1);
      break;
    }
  if (key === "bengaluru" && state === "Karnataka") {
    lat = 12.9716;
    lon = 77.5946;
  }
  if (key === "mysuru" && state === "Karnataka") {
    lat = 12.2958;
    lon = 76.6394;
  }
  return {
    id,
    name,
    state,
    lat,
    lon,
    pop,
    names: [
      ...new Set(
        [name, ...variants, ...(pop > 40000 ? aliases[key] || [] : [])]
          .map(clean)
          .filter((v) => v.length >= 2),
      ),
    ],
  };
});
function edits(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let v = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++)
      n.push(
        Math.min(
          n[j - 1] + 1,
          v[j] + 1,
          v[j - 1] + Number(a[i - 1] !== b[j - 1]),
        ),
      );
    v = n;
  }
  return v[b.length];
}
function quality(q: string, v: string) {
  if (q === v) return 100;
  if (v.startsWith(q)) return 77 - Math.min(v.length - q.length, 15);
  if (v.includes(" " + q)) return 58;
  if (q.length >= 4 && v.includes(q)) return 49;
  if (q.length >= 4 && v[0] === q[0] && Math.abs(q.length - v.length) <= 2) {
    const e = edits(q, v);
    if (e === 1 || (q.length >= 6 && e === 2)) return 86 - 6 * e;
  }
  return 0;
}
export const localities = (query: string) => {
  const q = clean(query).replace(/ india$/, "");
  const results: Hit[] = [];
  if (!["delhi", "chandigarh", "puducherry"].includes(q)) {
    const region = cities.filter((c) => c.state.toLowerCase() === q);
    if (region.length)
      return region
        .slice(0, 8)
        .map((c) => ({
          name: c.name,
          lat: c.lat,
          lon: c.lon,
          source: "GeoNames",
          code: "gn" + c.id,
          detail: c.state + " · choose a city in this region",
          quality: 95,
        }));
  }
  if (q.length < 2) return results;
  for (const c of cities) {
    const suffix = " " + c.state.toLowerCase();
    const term = q.endsWith(suffix) ? q.slice(0, -suffix.length) : q;
    let score = 0;
    for (const v of c.names) {
      score = Math.max(score, quality(term, v));
      if (score === 100) break;
    }
    if (score > 0)
      results.push({
        name: c.name,
        lat: c.lat,
        lon: c.lon,
        source: "GeoNames",
        code: "gn" + c.id,
        detail: c.state + " · " + c.lat.toFixed(3) + ", " + c.lon.toFixed(3),
        quality: score + Math.min(7, Math.log10(c.pop + 1)),
      });
  }
  return results.sort((a, b) => b.quality - a.quality).slice(0, 12);
};
export type Loader = (
  url: string,
  ttl?: number,
  timeout?: number,
) => Promise<any>;
export async function findPlaces(query: string, get: Loader, online = true) {
  const q = clean(query),
    list = localities(q);
  if (q.length < 2) return [];
  const rows=preview?preview.search(q):await sql(
    "select " +
      placeFields +
      " from places p where position(lower($1) in lower(name))>0 or position(lower($1) in lower(tags::text))>0 order by (lower(name)=lower($1)) desc,length(name) limit 25",
    [q],
  );
  for (const p of rows) {
    const score = Math.max(
      quality(q, clean(p.name)),
      ...Object.entries(p.tags)
        .filter(([k]) => k.startsWith("name:"))
        .map(([, v]) => quality(q, clean(String(v)))),
    );
    if (score)
      list.push({
        name: p.name,
        lat: p.lat,
        lon: p.lon,
        source: "OpenStreetMap",
        detail: [
          p.kind,
          p.tags["addr:city"],
          p.lat.toFixed(4) + ", " + p.lon.toFixed(4),
        ]
          .filter(Boolean)
          .join(" · "),
        quality: score,
        code: p.id,
      });
  }
  if (online && !list.some((h) => h.quality >= 95)) {
    const data = await get(
      "https://nominatim.openstreetmap.org/search?countrycodes=in&format=jsonv2&addressdetails=1&limit=8&q=" +
        encodeURIComponent(query.trim()),
      604800,
      7000,
    ).catch(() => []);
    for (const o of data) {
      const name = o.name || o.display_name.split(",")[0];
      const exact =
        clean(name) === q || clean(o.display_name).startsWith(q + " ");
      list.push({
        name: name.slice(0, 220),
        detail: o.display_name,
        lat: +o.lat,
        lon: +o.lon,
        source: "OpenStreetMap",
        quality: exact ? 102 : 89 + Number(o.importance || 0),
        code: o.osm_type + "/" + o.osm_id,
      });
    }
  }
  const sorted: Hit[] = [];
  for (const hit of list.sort((a, b) => b.quality - a.quality)) {
    if (
      !sorted.some(
        (o) =>
          o.code === hit.code ||
          (clean(o.name) === clean(hit.name) &&
            Math.hypot(o.lat - hit.lat, o.lon - hit.lon) < 0.015),
      )
    )
      sorted.push(hit);
  }
  return sorted.slice(0, 10);
}


