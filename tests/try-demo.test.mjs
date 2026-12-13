import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Script } from "node:vm";
import { chromium } from "playwright";

const location = new URL("../public/try.html", import.meta.url);

test("the standalone demo's single controller matches the CSP hash", async () => {
  const html = await readFile(location, "utf8");
  // This is the authored fixture's source boundary, not an HTML filter.
  const opening = "<script>";
  const closing = "</script>";
  const start = html.indexOf(opening);
  const end = html.indexOf(closing, start + opening.length);
  assert.ok(start >= 0 && end > start);
  const controller = html.slice(start + opening.length, end);
  assert.doesNotThrow(() => new Script(controller));
  const hash = createHash("sha256").update(controller).digest("base64");
  assert.ok(html.includes("'sha256-" + hash + "'"));
  assert.ok(html.includes("default-src 'none';"));
  assert.ok(html.includes('src="data:image/webp;base64,') || html.includes('src="data:image/jpeg;base64,'));
});

test("the Try demo edits, plays and exports offline on desktop and mobile", {
  skip: process.env.MOTIONWEB_BROWSER_TEST !== "1",
  timeout: 45_000,
}, async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.MOTIONWEB_TEST_CHROMIUM || undefined,
  });
  const temp = await mkdtemp(join(tmpdir(), "motionweb-try-"));
  try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    page.setDefaultTimeout(5_000);
    const requests = [];
    const errors = [];
    page.on("request", request => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(location.href);
    assert.equal(await page.locator("script").count(), 1);
    const scene = page.locator(".mcp-reel");
    const clip = page.locator("#demo-clip");
    const ratio = async () => {
      const box = await clip.boundingBox();
      return box.width / box.height;
    };
    assert.ok(Math.abs(await ratio() - 16 / 9) < .01);
    await page.getByRole("button", { name: "Pause" }).click();
    assert.equal(await scene.locator(".mcp-intro").evaluate(el => getComputedStyle(el).animationPlayState), "paused");
    await page.getByRole("button", { name: "Replay" }).click();
    await page.waitForFunction(() => {
      const animation = document.querySelector(".mcp-intro").getAnimations()[0];
      return animation.playState === "running" && animation.currentTime > 10;
    });

    const customTitle = '<img src="//example.com/bad">';
    await page.getByLabel("End card title").fill(customTitle);
    await page.getByLabel("Accent").selectOption("iris");
    await page.getByLabel("Aspect ratio").selectOption("tall");
    assert.ok(Math.abs(await ratio() - 9 / 16) < .01);
    assert.equal(await scene.locator(".mcp-demo-title-text").textContent(), customTitle);
    assert.equal(await scene.locator("img").count(), 1);
    assert.equal(await scene.evaluate(el => el.style.getPropertyValue("--mint")), "#d1b8ff");

    await page.setViewportSize({ width: 393, height: 852 });
    assert.ok(Math.abs(await ratio() - 9 / 16) < .01);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 393);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() => document.querySelector("#pause-button").disabled);
    assert.equal(await scene.locator(".mcp-outro").evaluate(el => getComputedStyle(el).opacity), "1");
    assert.equal(await scene.locator(".mcp-intro").evaluate(el => getComputedStyle(el).visibility), "hidden");

    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download editable HTML" }).click();
    const download = await downloading;
    assert.equal(download.suggestedFilename(), "motionweb-mcp-bridge-9x16.html");
    const downloadedPath = join(temp, download.suggestedFilename());
    await download.saveAs(downloadedPath);
    const exported = await readFile(downloadedPath, "utf8");
    assert.ok(exported.includes("&lt;img"));
    assert.ok(exported.includes('data-ratio="tall"'));
    assert.ok(exported.includes("#d1b8ff"));
    await page.goto(pathToFileURL(downloadedPath).href);
    assert.equal(await page.locator("script").count(), 0);
    assert.equal(await page.locator(".mcp-demo-title-text").textContent(), customTitle);
    assert.equal(await page.locator("img").count(), 1);
    assert.equal(await page.locator("img").evaluate(el => el.complete && el.naturalWidth > 0), true);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await rm(temp, { recursive: true, force: true });
  }
});
