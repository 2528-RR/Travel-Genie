import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = "docs/genie/";
fs.mkdirSync(dir, { recursive: true });
const root = process.env.BASE_URL || "http://localhost:4317";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 412, height: 900 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(72000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.goto(root);
  const click = async (name: string) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const snap = async (name: string) => {
    await p.waitForTimeout(450);
    await p.screenshot({ path: dir + name + ".png" });
  };
  const ask = async (message: string) => {
    await p.locator('textarea[aria-label="Ask Genie"]').fill(message);
    const answer = p.waitForResponse(
      (r) => r.url().endsWith("/v1/genie") && r.request().method() === "POST",
    );
    await click("Send");
    const row = await (await answer).json();
    console.log(
      message,
      row.model,
      row.plan?.action,
      row.message?.slice(0, 110),
      row.places?.length,
    );
    assert.equal(row.model, "device");
    await p
      .locator(".turn .mine")
      .filter({ hasText: message })
      .first()
      .waitFor({ timeout: 20000 });
    return row;
  };
  try {
    await click("Search India");
    await p.getByLabel("Search places").fill("hyderbad");
    await p.locator(".matches button").first().waitFor();
    assert.match(
      await p.locator(".matches button").first().innerText(),
      /Hyderabad/i,
    );
    await snap("Search");
    await click("Close");
    await click("Ask Genie");
    const a = await ask("I want to travel to Jaipur");
    assert.match(a.message, /starting/i);
    const r = await ask("Delhi");
    assert.deepEqual(
      r.change.points.map((x: any) => x.name),
      ["Delhi", "Jaipur"],
    );
    await snap("Route");
    await click("View map");
    await p.waitForTimeout(2400);
    await snap("Map");
    await click("Ask Genie");
    await ask("What can I see in Jaipur?");
    await p.locator(".turn").first().locator(".card").first().waitFor();
    await snap("Explore");
    await click("New chat");
    const h = await ask("मुझे दिल्ली से जयपुर जाना है");
    assert.equal(h.change.points.at(-1).name, "Jaipur");
    await snap("Hindi");
    await click("New chat");
    const v = await ask(
      "Bengaluru se Mysore jaana hai aur raste mein veg khana chahiye",
    );
    assert.deepEqual(
      v.change.points.map((x: any) => x.name),
      ["Bengaluru", "Mysuru"],
    );
    await p.locator(".turn").first().locator(".card").first().waitFor();
    await snap("Hinglish");
    await click("New chat");
    const f = await ask("Find food halfway");
    assert.ok(f.places.length > 0);
    const only = await ask("Only vegetarian please");
    assert.ok(
      only.places.length > 0 &&
        only.places.every(
          (x: any) =>
            Math.abs(0.5 - x.position) < 0.15 &&
            ["yes", "only"].includes(x.tags["diet:vegetarian"]),
        ),
    );
    await snap("FollowUp");
    const duration = await ask("How long will my trip take?");
    assert.match(duration.message, /143\.5 km/);
    console.log(
      "PASS search, clarification, map change, local guide, Hindi, Hinglish, constraints and route time",
    );
  } catch (err) {
    console.log((await p.locator("dialog").innerText()).slice(0, 620));
    await snap("Troubleshooting");
    throw err;
  }
} finally {
  await b.close();
}
