import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 430, height: 940 } });
  await p.goto("http://localhost:4317/#download");
  const link = p.getByRole("link", { name: "Download APK" });
  await link.waitFor();
  await p.locator('img[alt="QR code for APK download"]').waitFor();
  await p.waitForTimeout(800);
  await p.screenshot({ path: "docs/checkpoint/Download.png" });
  const download = p.waitForEvent("download");
  await link.click();
  const path = await (await download).path();
  const hash = (file: string) =>
    createHash("sha256").update(readFileSync(file)).digest("hex");
  assert.equal(hash(path), hash("mobile/TravelGenie.apk"));
  console.log("Browser download SHA-256 matches signed APK", hash(path));
} finally {
  await browser.close();
}
