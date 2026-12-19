import {Preview} from './preview'
import "dotenv/config";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import pg from "pg";
export const dir = process.env.DATA_DIR || ".local";
mkdirSync(dir, { recursive: true });
const url = process.env.DATABASE_URL;
if (
  !url &&
  process.env.NODE_ENV === "production" &&
  process.env.GUEST_ONLY !== "1"
)
  throw Error("DATABASE_URL required");
export const preview=!url&&process.env.GUEST_ONLY==='1'&&process.env.GENIE_PREPARE!=='1'?new Preview():null
const db = preview?null:url
  ? new pg.Pool({ connectionString: url })
  : new PGlite(dir + "/postgres", { extensions: { postgis } });
export async function sql(q: string, v: unknown[] = []): Promise<any[]> {
  if(!db)throw Error("Database unavailable in guest mode");return db instanceof PGlite
    ? (await db.query(q, v)).rows
    : (await db.query(q, v)).rows;
}
export async function one(q: string, v: unknown[] = []) {
  return (await sql(q, v))[0];
}
const schema = readFileSync("db/001.sql", "utf8");
if (db instanceof PGlite) await db.exec(schema);
else if(db)await db.query(schema);
export async function ingest(data: any) {
  const rows = data.elements
    .filter((x: any) => x.tags?.name && (x.center || x.lat))
    .map((x: any) => ({
      id: x.type + "/" + x.id,
      name: x.tags["name:en"] || x.tags.name,
      kind:
        x.tags.amenity ||
        x.tags.tourism ||
        x.tags.leisure ||
        x.tags.historic ||
        x.tags.waterway ||
        x.tags.natural ||
        x.tags.shop,
      lat: (x.center || x).lat,
      lon: (x.center || x).lon,
      tags: x.tags,
    }));
  if(preview)return preview.ingest(rows)
  await sql(
    `insert into places(id,name,kind,point,tags) select distinct on(id) id,name,kind,ST_SetSRID(ST_MakePoint(lon,lat),4326)::geography,tags from jsonb_to_recordset($1) as r(id text,name text,kind text,lon float,lat float,tags jsonb) on conflict(id) do update set tags=excluded.tags,point=excluded.point,name=excluded.name,seen=now()`,
    [JSON.stringify(rows)],
  );
}
if (
  existsSync("db/places.json") &&
  (preview||!(await one("select id from places limit 1")))
)
  await ingest(JSON.parse(readFileSync("db/places.json", "utf8")));
for (const file of ["db/jaipur.json", "db/mumbai.json"]) {
  if (!existsSync(file)) continue;
  const snapshot = JSON.parse(readFileSync(file, "utf8"));
  const first = snapshot.elements[0];
  if (
    preview||!(await one("select id from places where id=$1", [
      first.type + "/" + first.id,
    ]))
  )
    await ingest(snapshot);
}
export const placeFields =
  "p.id,p.name,p.kind,p.tags,ST_X(p.point::geometry) lon,ST_Y(p.point::geometry) lat";
export async function cleanup() {
  if(preview)return
  await sql("delete from cache where expires<$1", [Date.now()]);
  await sql("delete from events where added<now()-interval '90 days'");
  for (const t of ["sessions", "challenges"])
    await sql("delete from " + t + " where expires<$1", [Date.now()]);
}
await cleanup();
if(process.env.GENIE_PREPARE==='1'&&db instanceof PGlite)await db.close()


export async function cachedValue(id:string){return preview?preview.get(id):await one("select body from cache where id=$1 and expires>$2",[id,Date.now()])}
export async function remember(id:string,data:any,until:number){if(preview)return preview.store(id,data,until);await sql("insert into cache values($1,$2,$3) on conflict(id) do update set body=excluded.body,expires=excluded.expires",[id,JSON.stringify(data),until])}

