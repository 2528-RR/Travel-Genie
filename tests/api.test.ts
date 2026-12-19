import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { score, rank } from "../server/rank";
const root = (process.env.BASE_URL || "http://localhost:4317") + "/v1/";
async function call(
  path: string,
  data?: any,
  access?: string,
  method = data ? "POST" : "GET",
) {
  const r = await fetch(root + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-client": "android",
      ...(access ? { authorization: "Bearer " + access } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
test("weights, missing stars and distance", () => {
  assert.equal(score(0.8, 0.6, 1, 0.5), 77);
  const x = {
    id: "x",
    kind: "hotel",
    tags: {},
    name: "",
    n: 0,
    stars: null,
    distance: 0,
    days: 0,
    position: 0,
  };
  assert.equal(rank(x, 100, []).stars, null);
  assert.ok(
    rank(x, 100, ["hotel"]).score >
      rank({ ...x, distance: 100 }, 100, []).score,
  );
});
async function challenge() {
  const a = await call("auth/begin", {
    kind: "signup",
    email: randomUUID() + "@example.invalid",
    password: randomUUID(),
  });
  assert.equal(a.status, 202);
  const id = a.body.id;
  const code = (await call("auth/inbox/" + id)).body.code;
  assert.match(code, /^\d{6}$/);
  return { id, code };
}
test("five incorrect attempts invalidate a correct code", async () => {
  const { id, code } = await challenge();
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await call("auth/verify", {
          id,
          code: code === "000000" ? "111111" : "000000",
        })
      ).status,
      422,
    );
  assert.equal((await call("auth/verify", { id, code })).status, 422);
});
test("single use, auth, ownership, share revocation and rotated refresh", async () => {
  assert.equal((await call("trips")).status, 401);
  const input = await challenge(),
    verified = await call("auth/verify", input);
  assert.equal(verified.status, 200);
  assert.equal((await call("auth/verify", input)).status, 422);
  const { access, refresh } = verified.body;
  const t = await call(
    "trips",
    {
      title: "API test",
      mode: "car",
      points: [{ name: "Mysuru", lat: 12.2958, lon: 76.6394 }],
      stops: [],
    },
    access,
  );
  assert.equal(t.status, 200);
  const id = t.body.id,
    link = await call("share", { id }, access);
  const path = "shared/" + link.body.url.split("=")[1];
  assert.equal((await call(path)).body.title, "API test");
  await call("share", { id, revoke: true }, access);
  assert.equal((await call(path)).status, 404);
  assert.equal((await call("trips/" + id, {}, access, "DELETE")).status, 204);
  assert.equal((await call("auth/refresh", { refresh })).status, 200);
  assert.equal((await call("auth/refresh", { refresh })).status, 401);
  assert.equal((await call("trips", undefined, access)).status, 401);
});
test("real seeded route, spatial limits and grounded fallback", async () => {
  const r = await call("routes", {
    mode: "car",
    points: [
      { name: "Bengaluru", lat: 12.9716, lon: 77.5946 },
      { name: "Mysuru", lat: 12.2958, lon: 76.6394 },
    ],
  });
  const routeId = r.body[0].id;
  assert.ok(r.body[0].distance > 100000);
  const result = (await call("discover", { routeId, radius: 1000 })).body;
  assert.ok(
    result.places.length > 0 &&
      result.places.every((x: any) => x.distance <= 1000),
  );
  const a = await call("genie", { routeId, radius: 1000, message: "coffee" });
  assert.ok(
    a.body.places.length > 0 &&
      a.body.places.every((x: any) =>
        result.places.some((p: any) => p.id === x.id),
      ),
  );
  assert.equal(
    (
      await call("genie", {
        routeId,
        radius: 1000,
        message: "quiet family-friendly hotel",
      })
    ).body.places.length,
    0,
  );
});

import { newCode, expiresAt, validAt } from "../server/otp";
test("OTP format, expiry boundary and maximum attempts", () => {
  const start = 1000,
    expiry = expiresAt(start);
  assert.match(newCode(), /^\d{6}$/);
  assert.equal(expiry - start, 300000);
  assert.equal(validAt(expiry, expiry - 1, 4), true);
  assert.equal(validAt(expiry, expiry, 0), false);
  assert.equal(validAt(expiry, expiry - 1, 5), false);
});
