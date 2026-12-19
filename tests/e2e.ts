import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const root = process.env.BASE_URL || "http://localhost:4317";
fs.mkdirSync("docs/checkpoint", { recursive: true });
try {
  for (const [width, height] of [
    [1440, 930],
    [390, 844],
    [360, 800],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 800,
      hasTouch: width < 800,
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(45000);
    p.on("pageerror", (e) => console.log("error", e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 130));
    });
    const click = (name: string) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const snap = (name: string) =>
      p.screenshot({ path: "docs/checkpoint/" + name + width + ".png" });
    await p.goto(root);
    try {
      await p.locator(".card").first().waitFor();
      await p
        .waitForFunction(
          () => {
            const imgs = [
              ...document.querySelectorAll<HTMLImageElement>(".leaflet-tile"),
            ];
            return imgs.length > 0 && imgs.every((i) => i.complete);
          },
          undefined,
          { timeout: 25000 },
        )
        .catch(() => {});
      await p.waitForTimeout(450);
      await snap("Route");
      console.log(width, await p.locator("aside small").first().innerText());
      if (width === 1440) {
        const a = await new AxeBuilder({ page: p })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        console.log(
          "accessibility",
          a.violations.map((v) => [
            v.id,
            v.nodes.length,
            v.nodes[0].target,
            v.nodes[0].failureSummary,
          ]),
        );
      }
      if (width === 360) continue;
      await click("Edit");
      await click("Plan route");
      await click("Food");
      await p.locator(".card .summary").first().click();
      await snap("Detail");
      await click("Add to itinerary");
      await click("Save trip");
      await click("Create account");
      await p
        .getByLabel("Email", { exact: true })
        .fill(randomUUID() + "@example.invalid");
      await p.getByLabel("Password", { exact: true }).fill(randomUUID());
      await click("Send verification code");
      await click("Use local code");
      await click("Verify");
      await click("restaurant");
      await click("Save preferences");
      await click("Save itinerary");
      await click("Reopen");
      assert.ok(await p.locator("dialog .stop").count());
      await click("Close");
      await click("Ask Genie");
      await p
        .locator("textarea[aria-label='Ask Genie']")
        .fill("Find food halfway along the way");
      await click("Send");
      await p.locator("dialog .card").first().waitFor();
      await snap("Genie");
      await click("Close");
      await p.context().setOffline(true);
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.getByText("Offline · Saved itinerary details only").waitFor();
      await click("Reopen");
      await p.locator("dialog .stop").first().waitFor();
      console.log(
        "PASS signup, plan, filter, add, save, reopen, chat, offline",
        width,
      );
    } catch (e) {
      await snap("Failure");
      console.log((await p.locator("body").innerText()).slice(-450));
      throw e;
    }
    await p.close();
  }
} finally {
  await browser.close();
}
