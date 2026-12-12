import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

const enabled = process.env.MOTIONWEB_BROWSER_TEST === "1";
const root = fileURLToPath(new URL("../", import.meta.url));

test("reference video stays local and turns into a live, undoable source draft", {
  skip: !enabled, timeout: 60_000,
}, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-reference-test-"));
  let child;
  let browser;
  let closed;
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(workbench, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(workbench, "node_modules"), "junction");
    const fixture = join(workbench, "cuts.mp4");
    execFileSync(process.env.MOTIONWEB_TEST_FFMPEG || "ffmpeg", [
      "-y", "-f", "lavfi", "-i", "color=c=black:s=160x240:d=1:r=12",
      "-f", "lavfi", "-i", "color=c=white:s=160x240:d=1:r=12",
      "-filter_complex", "[0:v][1:v]concat=n=2:v=1[out]", "-map", "[out]",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", fixture
    ], { stdio: "ignore" });
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench, env: { PORT: "0" }, stdio: ["ignore", "pipe", "pipe"],
    });
    closed = once(child, "close");
    const address = await new Promise((ok, fail) => {
      let stdout = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        stdout += chunk;
        const match = stdout.match(/Motion Web running at (http:\/\/\S+) /);
        if (match) ok(match[1]);
      });
      child.on("error", fail);
      void closed.then(([code]) => fail(new Error("Server exited early (" + code + ")")), fail);
    });
    const browserOptions = { headless: true, ...(process.env.MOTIONWEB_TEST_CHROMIUM
      ? { executablePath: process.env.MOTIONWEB_TEST_CHROMIUM } : {}) };
    browser = await chromium.launch(browserOptions);
    const page = await browser.newPage();
    const unexpected = [];
    await page.route("**/*", async (route) => {
      if (route.request().url().startsWith(address) || route.request().url().startsWith("blob:")) await route.continue();
      else await route.abort(); // Offline verification, including outer shell fonts.
    });
    page.on("request", (request) => {
      if (request.method() !== "GET") unexpected.push(request);
    });
    await page.goto(address);
    await page.frameLocator("#previewFrame").locator("body > *").last().waitFor();
    const starter = await page.locator("#htmlEditor").inputValue();
    await page.getByText("Analyze reference video", { exact: true }).click();
    await page.getByLabel("Choose local reference video").setInputFiles(fixture);
    await page.getByText(/2 estimated scenes/).waitFor();
    assert.equal(unexpected.length, 0, "Analyzing video must not make any upload/save requests");
    await page.getByRole("button", { name: "Use as draft" }).click();
    const html = page.getByLabel("Edit HTML source");
    await html.waitFor();
    const frame = page.frameLocator("#previewFrame");
    await frame.getByText("Scene 2", { exact: true }).waitFor();
    const importRequest = unexpected.find(req => req.url().endsWith("/api/code"));
    assert.ok(importRequest);
    assert.doesNotMatch(importRequest.postData(), /blob:|data:video|cuts\.mp4/);
    await html.fill((await html.inputValue()).replace("Scene 2", "Edited layer"));
    await frame.getByText("Edited layer", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Save draft" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await frame.getByText("Scene 2", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Duration in seconds").inputValue(), "2");
    await page.getByRole("button", { name: "Undo" }).click();
    await page.waitForFunction((expected) => document.querySelector("#htmlEditor").value === expected, starter);
    assert.equal(await page.getByLabel("Duration in seconds").inputValue(), "12");
    await page.getByRole("button", { name: "Redo" }).click();
    await frame.getByText("Scene 2", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Duration in seconds").inputValue(), "2");
  } finally {
    await browser?.close();
    if (child) {
      child.kill();
      await closed;
    }
    await rm(workbench, { recursive: true, force: true });
  }
});
