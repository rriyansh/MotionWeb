import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const exec = promisify(execFile);
const enabled = process.env.MOTIONWEB_AUDIO_TEST === "1";

test("Chromium edits and plays offline cues, renders four offline voices and embeds audio in media", {
  skip: !enabled, timeout: 180_000,
}, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-audio-test-"));
  let child, closed, browser;
  const ffmpeg = process.env.MOTIONWEB_FFMPEG || "ffmpeg";
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(workbench, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(workbench, "node_modules"), "junction");
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench, env: { ...process.env, PORT: "0", MOTIONWEB_FFMPEG: ffmpeg, MOTIONWEB_HOST: "127.0.0.1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    closed = once(child, "close");
    const address = await new Promise((ok, fail) => {
      let stdout = "";
      child.stdout.setEncoding("utf8").on("data", (part) => {
        stdout += part;
        const match = stdout.match(/Motion Web running at (http:\/\/\S+) /);
        if (match) ok(match[1]);
      });
      child.on("error", fail);
      void closed.then(([code]) => fail(new Error("Server exited early (" + code + ")")), fail);
    });
    browser = await chromium.launch({ headless: true, executablePath: process.env.MOTIONWEB_TEST_CHROMIUM || undefined });
    const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.__audioStarts = 0;
      AudioBufferSourceNode.prototype.start = function (...args) {
        ++window.__audioStarts;
        return start.apply(this, args);
      };
    });
    await page.route("**/*", (route) => route.request().url().startsWith(address) ? route.continue() : route.abort());
    await page.goto(address);
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => document.querySelector("#voiceSelect").options.length === 4);
    await page.getByRole("button", { name: "Audio", exact: true }).click();
    await page.getByLabel("Effect", { exact: true }).selectOption("click");
    await page.getByRole("button", { name: "Add at playhead" }).click();
    await page.locator("#audioCueList").getByLabel("Seconds", { exact: true }).fill("0.25");
    await page.locator("#audioCueList").getByLabel("Seconds", { exact: true }).blur();
    await page.locator("#audioCueList").getByLabel("Volume %").fill("60");
    await page.locator("#audioCueList").getByLabel("Volume %").blur();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download effects WAV" }).click();
    assert.equal(await page.locator("#audioStatus").textContent(), "");
    const wav = await readFile(await (await downloaded).path());
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert(wav.subarray(44, 44 + 12000 * 2).every((value) => value === 0));
    assert(wav.subarray(44 + 12010 * 2, 44 + 12500 * 2).some((value) => value !== 0));
    await page.getByRole("button", { name: "Hear timeline effects" }).click();
    await page.waitForFunction(() => document.querySelector("#audioStatus").textContent !== "");
    assert.match(await page.locator("#audioStatus").textContent(), /Audio follows the preview/, JSON.stringify(errors));
    await page.waitForFunction(() => window.__audioStarts > 0);
    await page.getByRole("button", { name: "Mute timeline effects" }).click();
    assert.equal(await page.locator("#toggleEffects").getAttribute("aria-pressed"), "false");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.reload();
    await page.getByRole("button", { name: "Audio", exact: true }).click();
    assert.equal(await page.locator("#audioCueList").getByLabel("Volume %").inputValue(), "60");
    await page.getByLabel("Voiceover script").fill("Motion test.");
    const rendering = page.waitForResponse((r) => r.url().endsWith("/api/voiceover/preview"));
    await page.getByRole("button", { name: "Preview rendered voice" }).click();
    assert.equal((await rendering).status(), 200);
    await page.locator("#voiceAudioEl").waitFor({ state: "visible" });
    for (const voice of ["kal", "rms", "awb"]) {
      const response = await fetch(address + "/api/voiceover/preview", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Motion test.", voice }),
      });
      assert.equal(response.status, 200);
      assert((await response.arrayBuffer()).byteLength > 1000);
    }
    for (const [format, codec] of [["mp4", "aac"], ["webm", "opus"]]) {
      const response = await fetch(address + "/api/export/stream", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, duration: 1, fps: 15, html: "<p>Motion</p>", css: "p{color:red}",
          audioCues: [{ type: "click", time: 0.25, gain: 0.6 }], voiceover: format === "mp4" ? "Motion test." : "" }),
      });
      const events = (await response.text()).split("\n").filter(line => line.startsWith("data: ")).map(line => JSON.parse(line.slice(6)));
      assert.equal(events.at(-1).type, "done", JSON.stringify(events.at(-1)));
      const download = await fetch(address + events.at(-1).downloadUrl);
      assert.equal(download.status, 200);
      const path = join(workbench, "decoded-source." + format);
      await writeFile(path, Buffer.from(await download.arrayBuffer()));
      const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries",
        "stream=codec_name", "-of", "default=nk=1:nw=1", path]);
      assert.equal(stdout.trim(), codec);
      const { stdout: pcm } = await exec(ffmpeg, ["-v", "error", "-i", path, "-map", "0:a:0",
        "-ar", "48000", "-ac", "1", "-f", "s16le", "pipe:1"], { encoding: "buffer" });
      assert(pcm.some((value) => value !== 0));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    child?.kill();
    if (closed) await closed;
    await rm(workbench, { recursive: true, force: true });
  }
});
