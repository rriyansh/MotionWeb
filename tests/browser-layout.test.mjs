import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
test("preview can inspect exact frame steps, flag collision, and block a strict export", {
  skip: process.env.MOTIONWEB_BROWSER_TEST !== "1", timeout: 75_000,
}, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-layout-test-"));
  let child, closed, browser;
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(workbench, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(workbench, "node_modules"), "junction");
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench,
      env: { PORT:"0", MOTIONWEB_FFMPEG: process.env.MOTIONWEB_FFMPEG || "ffmpeg",
        MOTIONWEB_CHROMIUM_EXECUTABLE:process.env.MOTIONWEB_TEST_CHROMIUM },
      stdio: ["ignore", "pipe", "inherit"],
    });
    closed = once(child, "close");
    const address = await new Promise((ok, fail) => {
      let out = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        out += chunk;
        const match = out.match(/Motion Web running at (http:\/\/\S+) /);
        if (match) ok(match[1]);
      });
      child.once("error", fail);
      void closed.then(([code]) => fail(new Error("MotionWeb exited (" + code + ")")), fail);
    });
    browser = await chromium.launch({ headless:true, executablePath:process.env.MOTIONWEB_TEST_CHROMIUM || undefined });
    const page = await browser.newPage({ viewport:{width:393,height:852} });
    await page.route("**/*", r => r.request().url().startsWith(address) ? r.continue() : r.abort());
    const problems = [];
    const timelineRequests = [];
    page.on("pageerror", e => problems.push(e.message));
    page.on("request", request => {
      if (new URL(request.url()).pathname === "/timeline.mjs") timelineRequests.push(request.url());
    });
    await page.goto(address);
    await page.waitForFunction(() => document.getElementById("htmlEditor").value.length > 0);
    await page.getByRole("button", { name:"HTML",exact:true }).click();
    const editor = page.getByLabel("Edit HTML source");
    const marked = (name, left) =>
      `<div data-motion-safe data-motion-label="${name}" data-motion-collision="text" style="position:absolute;top:50px;left:${left}px;width:120px;height:90px;background:#fafafa;color:#111">${name}</div>`;
    const frame = page.frameLocator("#previewFrame");
    await editor.fill('<main data-motion-layout="studio">' + marked("Title",75) + marked("Subtitle",100) + '</main>');
    await frame.getByText("Subtitle", { exact:true }).waitFor();
    assert.equal(timelineRequests.length, 0, "loading and editing a scene do not fetch the frame-step module");
    await page.getByRole("button", { name:"Live Preview",exact:true }).click();
    await page.getByText("Layout check & frame steps", { exact:true }).click();
    assert.equal(await page.getByLabel("Check every media export frame").isChecked(), true);
    await page.getByLabel("5% guide").check();
    assert.equal(await page.locator("#safeAreaGuide").isVisible(), true);
    await page.getByLabel("Video frame rate").selectOption("60");
    const status = page.locator("#layoutStatus");
    await page.getByRole("button", { name:"Previous frame",exact:true }).click();
    await page.waitForFunction(() => /overlaps/.test(document.getElementById("layoutStatus").textContent));
    const time = async () => Number((await status.textContent()).match(/ at (\d+\.\d+)s/)?.[1]);
    const first = await time();
    await page.getByRole("button", { name:"Next frame",exact:true }).focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(previous => {
      const current = Number(document.getElementById("layoutStatus").textContent.match(/ at (\d+\.\d+)s/)?.[1]);
      return current > previous;
    }, first);
    assert.ok(Math.abs(await time() - first - 1/60) <= 0.0015);
    assert.equal(timelineRequests.length, 1, "both steps reuse the inspector's first module request");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByLabel("Export format").selectOption("html");
    assert.equal(await page.getByLabel("Check every media export frame").isDisabled(), true);
    await page.getByLabel("Export format").selectOption("mp4");
    const dialog = page.waitForEvent("dialog");
    const clicked = page.getByRole("button", { name:"Export",exact:true }).click();
    const error = await dialog;
    assert.match(error.message(), /geometry|layout/i);
    await error.accept();
    await clicked;
    assert.match(await status.textContent(), /Export layout.*overlaps/);
    await page.getByRole("button", { name:"HTML",exact:true }).click();
    await editor.fill('<main data-motion-layout="studio">' + marked("Inset witness",32) + '</main>');
    await frame.getByText("Inset witness", { exact:true }).waitFor();
    await page.getByRole("button", { name:"Live Preview",exact:true }).click();
    await page.getByRole("button", { name:"Next frame",exact:true }).click();
    await page.waitForFunction(() => /Inset witness outside the studio safe area/.test(document.getElementById("layoutStatus").textContent));
    assert.deepEqual(problems, []);
  } finally {
    await browser?.close();
    child?.kill();
    if (closed) await closed;
    await rm(workbench, {recursive:true,force:true});
  }
});
