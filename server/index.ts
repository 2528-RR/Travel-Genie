import express from "express";
import compression from "compression";
import helmet from "helmet";
import cors from "cors";
import cookie from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import sharp from "sharp";
import { readFileSync, existsSync } from "node:fs";
import { sql, one, placeFields, cleanup,preview } from "./db";
import { auth, identity, required, local, fail, mac } from "./auth";
import { geo, plan, point } from "./geo";
const app = express(),
  api = express.Router(),
  port = Number(process.env.PORT || 4317);
const origin =
  process.env.PUBLIC_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "http://localhost:" + port;
const allowed = [
  origin,
  "https://localhost",
  ...(local
    ? ["http://localhost", "http://127.0.0.1:" + port, "http://localhost:5173"]
    : []),
];
if (process.env.RENDER === "true") app.set("trust proxy", 1);
app.get("/healthz", async (_req, res) => {
  if(!preview)await one("select 1");
  res.json({ ok: true, commit: process.env.RENDER_GIT_COMMIT?.slice(0, 12) });
});
app.use(
  helmet({
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    contentSecurityPolicy: {
      directives: {
        "img-src": [
          "'self'",
          "data:",
          "blob:",
          "https://tile.openstreetmap.org",
        ],
        "upgrade-insecure-requests": local ? null : [],
      },
    },
    strictTransportSecurity: !local,
  }),
);
app.use(compression());
if (local)
  app.use((req, _res, next) => {
    if (!["localhost", "127.0.0.1", "[::1]", "10.0.2.2"].includes(req.hostname))
      fail("Unrecognized local host", 403);
    next();
  });
app.use("/v1", api);
api.use(
  cors({ origin: allowed, credentials: true }),
  cookie(),
  express.json({ limit: "3mb" }),
  rateLimit({ limit: 240, windowMs: 60000 }),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.get("origin") && !allowed.includes(req.get("origin")!))
      fail("Origin rejected", 403);
    if (req.method !== "GET" && (!req.is("json") || !req.get("x-client")))
      fail("Use the Travel Genie client", 403);
    next();
  },
  identity,
);
if (process.env.GUEST_ONLY === "1")
  api.use("/auth", (_req, res) => {
    res
      .status(503)
      .json({
        error:
          "This release supports guest travel planning. Accounts are unavailable.",
      });
  });
else api.use("/auth", auth);
api.use(geo);
api.get("/session", (_req, res) => res.json(res.locals.user || null));
api.get("/shared/:secret", async (req, res) => {if(preview)fail("Sharing is not enabled on this preview",404);
  const r = await one("select body from trips where share=$1 and until>$2", [
    mac(req.params.secret),
    Date.now(),
  ]);
  if (!r) fail("This link has expired or was revoked", 404);
  res.json({ ...r.body, reminder: undefined });
});
const pid = z.string().regex(/^(node|way|relation)\/\d+$/);
api.get("/reviews", async (req, res) => {if(preview){res.json([]);return}
  res.json(
    await sql(
      "select id,stars,body,photo,status,added,(select count(*) from votes where rid=r.id) helpful from reviews r where pid=$1 and (status='published' or uid=$2) order by added desc limit 25",
      [pid.parse(req.query.pid), res.locals.user?.id || null],
    ),
  );
});
api.get("/release", (_req, res) => {
  const file = "mobile/TravelGenie.apk";
  if (!existsSync(file)) {
    res.json(null);
    return;
  }
  const data = readFileSync(file);
  res.json({
    url: origin + "/TravelGenie.apk",
    local,
    version: "1.1",
    bytes: data.length,
    sha: createHash("sha256").update(data).digest("hex"),
  });
});
api.use(required);
const profile = z.object({
  likes: z.array(z.string().max(40)).max(30),
  history: z.boolean(),
  party: z.string().max(40),
  budget: z.string().max(40),
  diet: z.string().max(40),
});
api.put("/taste", async (req, res) => {
  const p = profile.parse(req.body),
    id = res.locals.user.id;
  await sql("update accounts set profile=$1 where id=$2", [
    JSON.stringify(p),
    id,
  ]);
  if (!p.history || req.body.reset)
    await sql("delete from events where uid=$1", [id]);
  res.json(p);
});
api.get("/history", async (_req, res) =>
  res.json(
    await sql(
      "select kind,feature,added from events where uid=$1 order by added desc limit 40",
      [res.locals.user.id],
    ),
  ),
);
api.post("/events", async (req, res) => {
  if (res.locals.user.profile.history)
    await sql("insert into events values($1,$2,$3,default)", [
      res.locals.user.id,
      z
        .enum(["save", "search", "tap", "skip", "rate", "trip"])
        .parse(req.body.kind),
      z.string().max(120).parse(req.body.feature),
    ]);
  res.sendStatus(204);
});
api.get("/favorites", async (_req, res) =>
  res.json(
    await sql(
      "select " +
        placeFields +
        " from favorites f join places p on p.id=f.pid where uid=$1",
      [res.locals.user.id],
    ),
  ),
);
api.put("/favorites", async (req, res) => {
  await sql(
    z.boolean().parse(req.body.on)
      ? "insert into favorites values($1,$2) on conflict do nothing"
      : "delete from favorites where uid=$1 and pid=$2",
    [res.locals.user.id, pid.parse(req.body.pid)],
  );
  res.sendStatus(204);
});
const trip = plan.extend({
  title: z.string().trim().min(1).max(90),
  stops: z
    .array(point.extend({ day: z.number().int().min(1).max(99) }))
    .max(50),
  reminder: z.string().max(40).optional(),
});
api.get("/trips", async (_req, res) =>
  res.json(
    await sql("select id,revision,body,until from trips where uid=$1", [
      res.locals.user.id,
    ]),
  ),
);
api.post("/trips", async (req, res) => {
  const body = JSON.stringify(trip.parse(req.body)),
    u = res.locals.user.id;
  const r = req.body.id
    ? await one(
        "update trips set body=$1,revision=revision+1,share=null,until=null where uid=$2 and id=$3 and revision=$4 returning id,revision,body",
        [
          body,
          u,
          z.uuid().parse(req.body.id),
          z.number().parse(req.body.revision),
        ],
      )
    : await one(
        "insert into trips(id,uid,body) values($1,$2,$3) returning id,revision,body",
        [randomUUID(), u, body],
      );
  if (!r) fail("Trip changed. Reopen before editing.", 409);
  res.json(r);
});
api.delete("/trips/:id", async (req, res) => {
  await sql("delete from trips where id=$1 and uid=$2", [
    z.uuid().parse(req.params.id),
    res.locals.user.id,
  ]);
  res.sendStatus(204);
});
api.post("/share", async (req, res) => {
  const token = randomBytes(24).toString("hex");
  const result = await one(
    "update trips set share=$1,until=$2 where id=$3 and uid=$4 returning id",
    [
      req.body.revoke ? null : mac(token),
      req.body.revoke ? null : Date.now() + 604800000,
      z.uuid().parse(req.body.id),
      res.locals.user.id,
    ],
  );
  if (!result) fail("Missing trip", 404);
  res.json({ url: req.body.revoke ? null : origin + "/#share=" + token });
});
api.post("/reviews", async (req, res) => {
  const r = z
    .object({
      pid,
      stars: z.number().int().min(1).max(5),
      body: z.string().trim().min(1).max(1500),
      photo: z.string().max(2600000).optional(),
    })
    .parse(req.body);
  const photo = r.photo
    ? "data:image/jpeg;base64," +
      (
        await sharp(Buffer.from(r.photo.split(",")[1] || "", "base64"), {
          limitInputPixels: 20000000,
        })
          .rotate()
          .resize({ width: 900, withoutEnlargement: true })
          .jpeg()
          .toBuffer()
      ).toString("base64")
    : null;
  await sql(
    "insert into reviews(id,uid,pid,stars,body,photo) values($1,$2,$3,$4,$5,$6) on conflict(uid,pid) do update set body=excluded.body,stars=excluded.stars,photo=excluded.photo,status='pending',added=now()",
    [randomUUID(), res.locals.user.id, r.pid, r.stars, r.body, photo],
  );
  res.sendStatus(202);
});
api.post("/feedback", async (req, res) => {
  const args = [res.locals.user.id, z.uuid().parse(req.body.id)];
  if (req.body.reason)
    await sql("insert into reports values($1,$2,$3) on conflict do nothing", [
      ...args,
      z.string().max(300).parse(req.body.reason),
    ]);
  else
    await sql("insert into votes values($1,$2) on conflict do nothing", args);
  res.sendStatus(204);
});
api.use("/moderation", (_req, res, next) => {
  if (res.locals.user.email !== process.env.MODERATOR_EMAIL)
    fail("Moderator access required", 403);
  next();
});
api.get("/moderation", async (_req, res) =>
  res.json(
    await sql(
      "select r.*,(select json_agg(reason) from reports where rid=r.id) reasons from reviews r where status='pending' or exists(select 1 from reports where rid=r.id) limit 20",
    ),
  ),
);
api.post("/moderation", async (req, res) => {
  const id = z.uuid().parse(req.body.id);
  await sql("update reviews set status=$1 where id=$2", [
    z.enum(["published", "rejected"]).parse(req.body.status),
    id,
  ]);
  await sql("delete from reports where rid=$1", [id]);
  res.sendStatus(204);
});
api.post("/devices", async (req, res) => {
  await sql(
    "insert into devices values($1,$2) on conflict(token) do update set uid=excluded.uid",
    [res.locals.user.id, z.string().max(4096).parse(req.body.token)],
  );
  res.sendStatus(204);
});
app.get("/TravelGenie.apk", (_req, res) =>
  res.download("mobile/TravelGenie.apk"),
);
app.use(
  "/assets",
  express.static("web/dist/assets", { maxAge: "1y", immutable: true }),
);
app.use(express.static("web/dist"));
const errors: express.ErrorRequestHandler = (e, _req, res, _next) => {
  if (e instanceof z.ZodError) {
    res
      .status(422)
      .json({ error: e.issues[0].path.join(".") + " " + e.issues[0].message });
    return;
  }
  const status = e.status || 500;
  if (status === 500) console.error(e.code || e.name, e.message?.slice(0, 100));
  res.status(status).json({
    error:
      status >= 500 && status !== 503
        ? "Request failed. Try again later."
        : e.message,
  });
};
app.use(errors);
setInterval(() => void cleanup(), 3600000).unref();
app.listen(port, local ? "127.0.0.1" : "0.0.0.0", () =>
  console.log("Travel Genie ready at " + origin),
);
if (local)
  app
    .listen(port, "::1")
    .on("error", () => console.warn("IPv6 loopback unavailable"));


