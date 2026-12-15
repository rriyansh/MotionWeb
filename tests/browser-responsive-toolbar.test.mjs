import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));

test("narrow workbench groups export and gives touch and keyboard seeking room", {
  skip: process.env.MOTIONWEB_BROWSER_TEST !== "1", timeout: 50_000,
}, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-toolbar-test-"));
  let child, closed, browser;
  try {
    for (const file of ["lib", "public", "server.mjs"]) {
      await cp(join(root, file), join(workbench, file), { recursive: true });
    }
    await symlink(join(root, "node_modules"), join(workbench, "node_modules"), "junction");
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench, env: { PATH: process.env.PATH, PORT: "0", MOTIONWEB_HOST: "127.0.0.1" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    closed = once(child, "close");
    const address = await new Promise((resolve, reject) => {
      let output = "";
      child.stdout.setEncoding("utf8").on("data", chunk => {
        output += chunk;
        const match = output.match(/Motion Web running at (http:\/\/127\.0\.0\.1:\d+) /);
        if (match) resolve(match[1]);
      });
      void closed.then(([code]) => reject(new Error("MotionWeb closed during launch: " + code)), reject);
    });
    browser = await chromium.launch({
      headless: true, executablePath: process.env.MOTIONWEB_TEST_CHROMIUM || undefined,
    });
    const page = await browser.newPage({ viewport: { width: 320, height: 700 }, hasTouch: true });
    await page.route("**/*", route =>
      route.request().url().startsWith(address) ? route.continue() : route.abort());
    const errorLog = [];
    page.on("pageerror", error => errorLog.push(error.message));
    await page.goto(address);
    await page.getByRole("textbox", { name: "Starter title" }).waitFor();
    await page.frameLocator("#previewFrame").getByText("Precision in Motion.", { exact: true }).waitFor();
    const exportSettings = page.getByRole("group", { name: "Export settings" });
    const format = exportSettings.getByLabel("Export format");
    const resolution = exportSettings.getByLabel("Export resolution");
    const exportButton = exportSettings.getByRole("button", { name: "Export", exact: true });
    const playback = page.getByRole("group", { name: "Playback controls" });
    const seek = page.getByRole("slider", { name: "Seek animation timeline" });

    const sameRow = (first, second) => Math.abs(first.y + first.height / 2 - second.y - second.height / 2) <= 1;
    for (const width of [320, 393, 820, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await format.selectOption("react");
      const measures = await page.evaluate(() => {
        const box = selector => {
          const { x, y, width, height, right, bottom } = document.querySelector(selector).getBoundingClientRect();
          return { x, y, width, height, right, bottom };
        };
        return {
          doc: document.documentElement.scrollWidth,
          bar: box(".timeline-bar"),
          workspace: box(".workspace"),
          seek: box("#timelineSlider"),
          format: box("#exportFormat"),
          resolution: box("#exportResolution"),
          export: box("#exportBtn"),
          play: box("#playPauseBtn"),
          replay: box("#replayBtn"),
          time: box("#timelineTime"),
        };
      });
      assert.ok(measures.doc <= width, "workbench must not scroll sideways at " + width);
      assert.ok(measures.export.right <= measures.workspace.right, "Export must stay in the workbench at " + width);
      assert.ok(measures.format.width > 80, "Format needs room even for a long selection at " + width);
      assert.ok(sameRow(measures.resolution, measures.export));
      assert.ok(sameRow(measures.format, measures.export));
      assert.ok(sameRow(measures.play, measures.replay));
      assert.match(await page.locator("#exportFormatHint").textContent(), /Requires React/);
      assert.ok(await exportButton.isEnabled());
      if (width < 760) {
        assert.ok(measures.seek.height >= 44);
        assert.ok(measures.seek.width >= measures.bar.width - 30);
        assert.ok(measures.seek.y >= measures.play.bottom);
        assert.ok(measures.time.x > measures.replay.right);
      } else {
        assert.ok(sameRow(measures.seek, measures.play));
      }
    }
    await page.setViewportSize({ width: 320, height: 700 });
    await format.selectOption("mp4");
    assert.ok(await resolution.isEnabled());
    await playback.getByRole("button", { name: "Pause" }).click();
    await seek.press("Home");
    await seek.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector("#timelineTime").textContent.startsWith("0.01s"));
    assert.equal(await seek.inputValue(), "10");
    assert.equal(await seek.evaluate(node => getComputedStyle(node).outlineStyle), "solid");
    await playback.getByRole("button", { name: "Replay" }).click();
    assert.ok(await playback.getByRole("button", { name: "Pause" }).isVisible());
    assert.deepEqual(errorLog, []);
  } finally {
    await browser?.close();
    child?.kill();
    if (closed) await closed;
    await rm(workbench, { recursive: true, force: true });
  }
});
