import { interpret, recommend, exclusions, checkedQuestion } from "./guide";
import { intent, engine, types } from "./intent";
import { findPlaces } from "./search";
import { Router } from "express";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { sql, one, placeFields, ingest } from "./db";
import { fail, mac } from "./auth";
import { rank, type Candidate } from "./rank";
import Hours from "opening_hours";
export const geo = Router();
const env = process.env;
const seed = JSON.parse(readFileSync("db/route.json", "utf8")).routes[0];
export const point = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  name: z.string().max(300),
});
export const plan = z.object({
  points: z.array(point).min(1).max(12),
  mode: z.enum(["car", "bike", "walk", "transit"]),
});
const gates = new Map<string, number>();
async function get(url: string, ttl = 86400, timeout = 8000) {
  const id = mac(url),
    hit = await one("select body from cache where id=$1 and expires>$2", [
      id,
      Date.now(),
    ]);
  if (hit) return hit.body;
  const host = new URL(url).host;
  if (
    host === "nominatim.openstreetmap.org" ||
    host.includes("openstreetmap.de") ||
    host.includes("project-osrm.org") ||
    host.includes("overpass-api.de")
  ) {
    const at = Math.max(Date.now(), gates.get(host) || 0);
    if (at - Date.now() > 5000) throw Error("Provider busy");
    gates.set(host, at + 1100);
    if (at > Date.now())
      await new Promise((ok) => setTimeout(ok, at - Date.now()));
  }
  const r = await fetch(url, {
    headers: {
      "User-Agent": env.USER_AGENT || "TravelGenie/0.1 (India local preview)",
    },
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw Error("Provider unavailable");
  const obj = await r.json();
  await sql(
    "insert into cache values($1,$2,$3) on conflict(id) do update set body=excluded.body,expires=excluded.expires",
    [id, JSON.stringify(obj), Date.now() + ttl * 1000],
  );
  return obj;
}
geo.get("/search", async (req, res) => {
  const q = z.string().trim().min(2).max(125).parse(req.query.q);
  res.json(await findPlaces(q, get, req.query.local !== "1"));
});
type XY = [number, number];
geo.post("/routes", async (req, res) => {
  const { points, mode } = plan.parse(req.body);
  const coords = points.map((p) => [p.lon, p.lat] as XY);
  const path = coords.map((x) => x.join(",")).join(";");
  const fallback = path === "77.5946,12.9716;76.6394,12.2958" && mode === "car";
  const base = {
    car: env.CAR_URL || "https://router.project-osrm.org/route/v1/driving",
    bike:
      env.BIKE_URL ||
      "https://routing.openstreetmap.de/routed-bike/route/v1/driving",
    walk:
      env.WALK_URL ||
      "https://routing.openstreetmap.de/routed-foot/route/v1/driving",
    transit: env.TRANSIT_URL,
  }[mode];
  if (!base && points.length > 1)
    fail(
      "No verified " +
        mode +
        " routing coverage configured. Try driving or explore an area.",
      422,
    );
  const routes =
    points.length === 1
      ? [
          {
            geometry: { type: "Point", coordinates: coords[0] },
            distance: 0,
            duration: 0,
          },
        ]
      : fallback
        ? [seed]
        : (
            await get(
              base +
                "/" +
                path +
                "?overview=full&alternatives=true&geometries=geojson",
              1800,
            ).catch(() => null)
          )?.routes;
  if (!routes?.length)
    fail("Route unavailable. Check pins or try again later.", 503);
  const result = [];
  for (const r of routes.slice(0, 3)) {
    const id = randomUUID(),
      body = {
        id,
        geometry: r.geometry,
        distance: r.distance,
        duration: r.duration,
        seed: fallback,
      };
    await sql("insert into cache values($1,$2,$3)", [
      id,
      JSON.stringify(body),
      Date.now() + 1800000,
    ]);
    result.push(body);
  }
  res.json(result);
});
const imports = new Map<string, { job: Promise<string>; until: number }>();
async function loadArea(near: string) {
  const query =
    '[out:json][timeout:40];nwr[~"^(tourism|amenity|leisure|historic|shop|natural|waterway)$"~"^(' +
    types.join("|") +
    ')$"]["name"]' +
    near +
    ";out center 2500;";
  const url =
    "https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query);
  const key = mac(url);
  for (const [k, v] of imports) if (v.until < Date.now()) imports.delete(k);
  if (!imports.has(key)) {
    const job = get(url, 21600, 55000)
      .then(async (data) => {
        if (!data.elements?.length && data.remark) throw Error("No data");
        await ingest(data);
        return data.remark || data.elements.length === 2500
          ? "Partial results from OpenStreetMap."
          : "";
      })
      .catch(() => {
        const hit = imports.get(key);
        if (hit) hit.until = Date.now() + 45000;
        return "Provider unavailable. Showing cached places only.";
      });
    imports.set(key, { job, until: Date.now() + 21600000 });
  }
  return imports.get(key)!.job;
}
async function retrieve(input: unknown, user: any, wait = false) {
  const { routeId, radius, refresh } = z
    .object({
      routeId: z.uuid(),
      radius: z.number().int().min(100).max(20000),
      refresh: z.boolean().default(false),
    })
    .parse(input);
  const cached = await one(
    "select body from cache where id=$1 and expires>$2",
    [routeId, Date.now()],
  );
  if (!cached) fail("Recalculate the route to refresh this search.", 410);
  const { geometry, seed } = cached.body,
    area = geometry.type === "Point";
  let warning = "";
  if (!seed || refresh || radius > 1800) {
    const line: XY[] = area ? [geometry.coordinates] : geometry.coordinates;
    const sample = line
      .filter(
        (_, i) =>
          i % Math.ceil(line.length / 45) === 0 || i === line.length - 1,
      )
      .map(([x, y]) => y + "," + x)
      .join(",");
    const near = "(around:" + radius + "," + sample + ")";
    const loading = loadArea(near);
    warning = wait
      ? await loading
      : await Promise.race([
          loading,
          new Promise<string>((resolve) =>
            setTimeout(() => resolve("Updating places…"), 550),
          ),
        ]);
  }
  const rows = await sql(
    `with g as(select ST_SetSRID(ST_GeomFromGeoJSON($1::text),4326) shape),ratings as(select pid,avg(stars)::float stars,count(*)::int n from reviews where status='published' group by pid)
 select ${placeFields},ST_Distance(p.point,g.shape::geography) distance,case when GeometryType(shape)='POINT' then 0 else ST_LineLocatePoint(shape,p.point::geometry) end position,coalesce(n,0) n,stars,extract(epoch from (now()-seen))/86400 days from places p cross join g left join ratings on pid=p.id where ST_DWithin(p.point,shape::geography,$2) order by distance limit 3000`,
    [JSON.stringify(geometry), radius],
  );
  const profile = user?.profile || {};
  const learnt = profile.history
    ? await sql(
        `select feature from events where uid=$1 group by feature having count(*)>=3 and sum((case kind when 'skip' then -1 when 'save' then 3 when 'rate' then 2 else 1 end)*power(0.5,extract(epoch from(now()-added))/5184000))>=3`,
        [user.id],
      )
    : [];
  const taste = [
    ...new Set<string>(
      [
        ...(profile.likes || []),
        profile.diet?.toLowerCase(),
        profile.budget?.toLowerCase(),
        ...learnt.map((x) => x.feature),
      ].filter(Boolean),
    ),
  ];
  const total = rows.reduce((s, p) => s + Number(p.n), 0);
  const prior = total ? rows.reduce((s, p) => s + p.n * p.stars, 0) / total : 3;
  const result = rows
    .map((p: Candidate) => {
      let open = null;
      if (p.tags.opening_hours)
        try {
          open = new Hours(p.tags.opening_hours).getState();
        } catch {
          open = null;
        }
      return { ...rank(p, radius, taste, prior), open };
    })
    .sort((a, b) => b.score - a.score || a.distance - b.distance);
  return {
    places: result,
    warning,
    area,
    updating: warning === "Updating places…",
  };
}
geo.post("/discover", async (req, res) => {
  res.json(await retrieve(req.body, res.locals.user));
});
geo.post("/genie", async (req, res) => {
  const answer = await interpret(req.body, get);
  if ("comparison" in answer && req.body.routeId) {
    const data = await retrieve(req.body, res.locals.user);
    const ids = exclusions(req.body.previous).slice(0, 5);
    const places = data.places
      .filter((x) => ids.includes(x.id))
      .sort((a, b) => a.distance - b.distance);
    const facts = places
      .map((p) => p.name + " · " + Math.round(p.distance) + " m")
      .join("; ");
    res.json({
      ...answer,
      places,
      message: facts
        ? "Straight-line distance from " +
          (data.area ? "the centre" : "the route") +
          ", nearest first. " +
          facts
        : "No earlier matches on the current map.",
    });
    return;
  }
  if (
    "discover" in answer &&
    answer.discover &&
    !("change" in answer) &&
    req.body.routeId
  ) {
    const data = await retrieve(
      { ...req.body, radius: answer.plan.radius || req.body.radius },
      res.locals.user,
    );
    const result = await recommend(
      answer.plan,
      data.places,
      exclusions("exclude" in answer ? answer.exclude : []),
      data.area,
      checkedQuestion(req.body.message),
    );
    res.json({
      ...answer,
      ...result,
      warning: data.warning,
      updating: data.updating,
    });
    return;
  }
  res.json(answer);
});
geo.post("/genie/results", async (req, res) => {
  const data = await retrieve(req.body, res.locals.user);
  const ready =
    data.updating && !data.places.length
      ? await retrieve(req.body, res.locals.user, true)
      : data;
  const result = await recommend(
    intent.parse(req.body.plan),
    ready.places,
    [],
    ready.area,
    checkedQuestion(req.body.message),
  );
  data.warning = ready.warning;
  data.updating = ready.updating;
  res.json({ ...result, warning: data.warning, updating: data.updating });
});
geo.get("/area", async (req, res) => {
  const lat = z.coerce.number().min(-90).max(90).parse(req.query.lat),
    lon = z.coerce.number().min(-180).max(180).parse(req.query.lon);
  const url =
    "https://en.wikipedia.org/w/api.php?format=json&action=query&generator=geosearch&ggsradius=10000&ggslimit=8&ggscoord=" +
    lat +
    "%7C" +
    lon +
    "&prop=extracts%7Cinfo&exintro=1&explaintext=1&exsentences=3&inprop=url&exlimit=8";
  const data = await get(url).catch(() => null);
  const pages = Object.values(data?.query?.pages || {}).map((x: any) => ({
    title: x.title,
    excerpt: x.extract,
    url: x.fullurl,
  }));
  const titles = pages
    .slice(0, 5)
    .map((p) => p.title)
    .join("|");
  if (titles) {
    const entities = await get(
      "https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&sites=enwiki&props=descriptions&languages=en&titles=" +
        encodeURIComponent(titles),
    ).catch(() => null);
    for (const item of Object.values(entities?.entities || {}) as any[]) {
      if (item.id && /^Q\d+$/.test(item.id) && item.descriptions?.en?.value)
        pages.push({
          title: "Wikidata · " + item.id,
          excerpt: item.descriptions.en.value,
          url: "https://www.wikidata.org/wiki/" + item.id,
        });
    }
  }
  res.json(pages);
});

// Provider content is requested only in the standalone review view, never persisted.
geo.get("/external-reviews", async (req, res) => {
  const key = env.GOOGLE_PLACES_API_KEY;
  if (!key) {
    res.json(null);
    return;
  }
  const p = await one(
    "select " + placeFields + " from places p where p.id=$1",
    [z.string().max(90).parse(req.query.pid)],
  );
  if (!p) fail("Unknown place", 404);
  try {
    const r = await fetch(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask":
            "places.displayName,places.location,places.rating,places.userRatingCount,places.googleMapsUri,places.reviews,places.attributions",
        },
        body: JSON.stringify({
          textQuery: p.name,
          locationBias: {
            circle: {
              center: { latitude: p.lat, longitude: p.lon },
              radius: 120,
            },
          },
          maxResultCount: 3,
        }),
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!r.ok) throw Error();
    const hits = (await r.json()).places?.filter(
      (x: any) =>
        x.displayName?.text.toLowerCase() === p.name.toLowerCase() &&
        Math.hypot(x.location.latitude - p.lat, x.location.longitude - p.lon) <
          0.00075,
    );
    res.json(hits?.length === 1 ? hits[0] : null);
  } catch {
    res.json(null);
  }
});
geo.get("/sources", (_req, res) =>
  res.json({
    google: !!env.GOOGLE_PLACES_API_KEY,
    provider: engine(),
    guestOnly: process.env.GUEST_ONLY === "1",
  }),
);
