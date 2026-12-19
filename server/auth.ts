import { newCode, expiresAt, validAt } from "./otp";
import express, { type RequestHandler } from "express";
import { randomUUID as uid, randomBytes, createHmac } from "node:crypto";
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import nodemailer from "nodemailer";
import { sql, one, dir } from "./db";
const env = process.env;
export const local = env.NODE_ENV !== "production";
const file = dir + "/secret";
if (!local && env.GUEST_ONLY === "1" && !env.JWT_SECRET)
  env.JWT_SECRET = randomBytes(48).toString("hex");
if (!local && !env.JWT_SECRET) throw Error("JWT_SECRET required");
if (local && !existsSync(file))
  writeFileSync(file, randomBytes(48).toString("hex"), { mode: 0o600 });
const key = env.JWT_SECRET || readFileSync(file, "utf8");
export const mac = (s: string) =>
  createHmac("sha256", key).update(s).digest("hex");
export function fail(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}
export const auth = express.Router();
const creds = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(10)
    .refine((x) => Buffer.byteLength(x) <= 72, "Use at most 72 bytes"),
  kind: z.enum(["login", "signup", "reset"]),
});
const inbox = new Map<string, { code: string; expires: number }>();
setInterval(() => {
  for (const [id, item] of inbox)
    if (item.expires <= Date.now()) inbox.delete(id);
}, 60000).unref();
const smtp = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
const token = (id: string, sid: string, t: string) =>
  jwt.sign({ sid, t }, key, {
    algorithm: "HS256",
    issuer: "travel-genie",
    audience: "traveller",
    subject: id,
    jwtid: uid(),
    expiresIn: t === "access" ? "10m" : "30d",
  });
const pair = (id: string, sid: string) => ({
  access: token(id, sid, "access"),
  refresh: token(id, sid, "refresh"),
});
function decode(t: string, kind: string) {
  try {
    const r = jwt.verify(t, key, {
      algorithms: ["HS256"],
      issuer: "travel-genie",
      audience: "traveller",
    }) as jwt.JwtPayload;
    return r.t === kind ? r : undefined;
  } catch {
    return undefined;
  }
}
const cookie = {
  secure: !local,
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/v1",
};
function issue(
  req: express.Request,
  res: express.Response,
  t: ReturnType<typeof pair>,
) {
  if (req.get("x-client") === "android") return res.json(t);
  res
    .cookie("access", t.access, { ...cookie, maxAge: 600000 })
    .cookie("refresh", t.refresh, { ...cookie, maxAge: 2592000000 })
    .json({ ok: true });
}
export const identity: RequestHandler = async (req, res, next) => {
  const r = decode(
    req.get("authorization")?.slice(7) || req.cookies.access,
    "access",
  );
  if (r) {
    const a = await one(
      "select a.id,a.profile,a.email from accounts a join sessions s on s.uid=a.id where s.id=$1 and a.id=$2 and s.expires>$3",
      [r.sid, r.sub, Date.now()],
    );
    if (a) {
      res.locals.user = a;
      res.locals.sid = r.sid;
    }
  }
  next();
};
export const required: RequestHandler = (_req, res, next) => {
  if (!res.locals.user) fail("Sign in to continue", 401);
  next();
};
const throttle = rateLimit({ windowMs: 3600000, limit: 30 });
const mailThrottle = rateLimit({
  windowMs: 3600000,
  limit: 6,
  keyGenerator: (r) => mac(String(r.body?.email).toLowerCase().trim()),
});
const fake = bcrypt.hashSync(uid(), 12);
auth.post("/begin", throttle, mailThrottle, async (req, res) => {
  const { email, password, kind } = creds.parse(req.body);
  if (!smtp && !local) fail("Email is unavailable. Continue as guest.", 503);
  const a = await one("select * from accounts where email=$1", [email]);
  const pass =
    kind === "login" ? await bcrypt.compare(password, a?.pass || fake) : false;
  const hash = kind === "login" ? "" : await bcrypt.hash(password, 12);
  const valid = kind === "signup" ? !a : !!a && (kind === "reset" || pass);
  const id = uid(),
    code = newCode(),
    now = Date.now();
  const result = await one(
    "insert into challenges select $1,$2,$3,$4,$5,$6,0,$7 where not exists(select 1 from challenges where email=$2 and created>$8) returning id",
    [
      id,
      email,
      kind,
      mac(valid ? id + code : uid()),
      hash,
      expiresAt(now),
      now,
      now - 60000,
    ],
  );
  if (!result) fail("Wait 60 seconds before requesting a new code.", 429);
  await sql("delete from challenges where email=$1 and id<>$2", [email, id]);
  if (valid) {
    if (smtp)
      await smtp.sendMail({
        from: env.EMAIL_FROM,
        to: email,
        subject: "Travel Genie verification",
        text:
          "Verification code " +
          code +
          " for " +
          kind +
          ". Expires in 5 minutes. Do not share it.",
      });
    else inbox.set(id, { code, expires: expiresAt(now) });
  }
  res.status(202).json({ id, local: local && !smtp });
});
if (local && !smtp)
  auth.get("/inbox/:id", (req, res) => {
    const hit = inbox.get(req.params.id);
    res.json({ code: hit && hit.expires > Date.now() ? hit.code : null });
  });
auth.post("/verify", throttle, async (req, res) => {
  const { id, code } = z
    .object({ id: z.uuid(), code: z.string().regex(/^\d{6}$/) })
    .parse(req.body);
  const row = await one(
    "delete from challenges where id=$1 and mac=$2 and attempts<5 and expires>$3 returning *",
    [id, mac(id + code), Date.now()],
  );
  if (!row || !validAt(Number(row.expires), Date.now(), row.attempts)) {
    await sql(
      "update challenges set attempts=attempts+1 where id=$1 and attempts<5",
      [id],
    );
    fail("Code invalid or expired. Request another after the cooldown.", 422);
  }
  inbox.delete(id);
  if (row.kind === "signup")
    await sql("insert into accounts values($1,$2,$3,default)", [
      uid(),
      row.email,
      row.pending,
    ]);
  const a = await one("select id from accounts where email=$1", [row.email]);
  if (row.kind === "reset") {
    await sql("update accounts set pass=$2 where id=$1", [a.id, row.pending]);
    await sql("delete from sessions where uid=$1", [a.id]);
    res.json({ reset: true });
    return;
  }
  const sid = uid(),
    t = pair(a.id, sid);
  await sql("insert into sessions values($1,$2,$3,$4)", [
    sid,
    a.id,
    mac(t.refresh),
    Date.now() + 2592000000,
  ]);
  issue(req, res, t);
});
auth.post("/refresh", async (req, res) => {
  const raw = req.cookies.refresh || req.body?.refresh,
    r = decode(raw, "refresh");
  if (!r?.sub) fail("Please sign in again", 401);
  const t = pair(r.sub, r.sid);
  const ok = await one(
    "update sessions set digest=$1 where id=$2 and digest=$3 and expires>$4 returning id",
    [mac(t.refresh), r.sid, mac(raw), Date.now()],
  );
  if (!ok) {
    await sql("delete from sessions where id=$1", [r.sid]);
    fail("Session expired", 401);
  }
  issue(req, res, t);
});
auth.post("/logout", async (req, res) => {
  const sid =
    res.locals.sid ||
    decode(req.cookies.refresh || req.body?.refresh, "refresh")?.sid;
  if (sid) await sql("delete from sessions where id=$1", [sid]);
  res
    .clearCookie("refresh", cookie)
    .clearCookie("access", cookie)
    .sendStatus(204);
});
