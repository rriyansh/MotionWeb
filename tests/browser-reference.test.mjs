import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright";

const enabled = process.env.MOTIONWEB_BROWSER_TEST === "1";
const integrated = process.env.MOTIONWEB_STUDIO_TEST === "1";
const sources = process.env.MOTIONWEB_SOURCE_TEST === "1";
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
    const webm = join(workbench, "cuts.webm");
    const mov = join(workbench, "cuts.mov");
    execFileSync(process.env.MOTIONWEB_TEST_FFMPEG || "ffmpeg", [
      "-y", "-f", "lavfi", "-i", "color=c=black:s=160x240:d=1:r=12",
      "-f", "lavfi", "-i", "color=c=white:s=160x240:d=1:r=12",
      "-filter_complex", "[0:v][1:v]concat=n=2:v=1[out]", "-map", "[out]",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", fixture
    ], { stdio: "ignore" });
    if (integrated) {
      const ffmpeg = process.env.MOTIONWEB_TEST_FFMPEG || "ffmpeg";
      execFileSync(ffmpeg, ["-y", "-i", fixture, "-c:v", "libvpx", "-b:v", "150k", webm], { stdio: "ignore" });
      execFileSync(ffmpeg, ["-y", "-i", fixture, "-c", "copy", "-movflags", "+faststart", mov], { stdio: "ignore" });
    }
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench, env: { PORT: "0", MOTIONWEB_CHROMIUM_EXECUTABLE: process.env.MOTIONWEB_TEST_CHROMIUM }, stdio: ["ignore", "pipe", "pipe"],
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
    const upload = page.getByLabel("Choose local reference video");
    if (integrated) {
      await upload.setInputFiles({ name: "corrupt.mov", mimeType: "video/quicktime", buffer: Buffer.from("not a video") });
      await page.getByText(/cannot decode the video/).waitFor();
      await upload.setInputFiles(webm);
      await page.getByText(/2 estimated scenes/).waitFor();
      await upload.setInputFiles(mov);
      await page.waitForFunction(() => /2 estimated scenes|cannot decode/.test(document.getElementById("referenceStatus").textContent));
      const movStatus = await page.locator("#referenceStatus").textContent();
      assert.match(movStatus, /2 estimated scenes|cannot decode/);
      console.log("MOV browser decode:", /2 estimated scenes/.test(movStatus) ? "passed" : "codec not available, fallback explained");
    }
    await upload.setInputFiles(fixture);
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
    const saved = page.waitForResponse(response => response.url().endsWith("/api/code") && response.ok());
    await page.getByRole("button", { name: "Save draft" }).click();
    await saved;
    await page.getByRole("button", { name: "Undo" }).click();
    await frame.getByText("Scene 2", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Duration in seconds").inputValue(), "2");
    await page.getByRole("button", { name: "Undo" }).click();
    await page.waitForFunction((expected) => document.querySelector("#htmlEditor").value === expected, starter);
    assert.equal(await page.getByLabel("Duration in seconds").inputValue(), "12");
    await page.getByRole("button", { name: "Redo" }).click();
    await frame.getByText("Scene 2", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Duration in seconds").inputValue(), "2");

    if (integrated) {
      // Use an actual test Worker transport, not a real model download or GPU.
      await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: {} }));
      await page.route("**/gemma-worker.mjs", route => route.fulfill({
        status: 200,
        contentType: "text/javascript",
        body: `self.onmessage = () => self.postMessage({
          type: "result",
          text: JSON.stringify({
            title:"Warm Motion", subtitle:"A fixture", accent:"#ff5733", background:"#222222", motion:"rise"
          })
        })`,
      }));
      await page.reload();
      await frame.getByText("Scene 2", { exact: true }).waitFor();
      await page.getByText("Generate with Gemma on this device", { exact: true }).click();
      await page.getByPlaceholder("Message Motion Web...").fill("A warm motion introduction");
      await page.getByRole("button", { name: "Generate draft" }).click();
      await page.getByText("Local Gemma draft saved.", { exact: false }).waitFor();
      await frame.getByText("Warm Motion", { exact: true }).waitFor();

      await page.getByLabel("Export format").selectOption("html");
      await page.getByLabel("Export resolution").selectOption("1080p");
      const exported = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export", exact: true }).click();
      const download = await exported;
      assert.match(download.suggestedFilename(), /\.html$/);
      assert.match(await readFile(await download.path(), "utf8"), /Warm Motion/);
      const request = unexpected.find(req => req.url().endsWith("/api/export/stream"));
      assert.equal(request.postDataJSON().resolution, "1080p");
      assert.equal(request.postDataJSON().format, "html");

      if (sources) {
        await page.getByLabel("Export format").selectOption("react");
        const reactDownload = page.waitForEvent("download");
        await page.getByRole("button", { name: "Export", exact: true }).click();
        const react = await reactDownload;
        assert.match(react.suggestedFilename(), /\.mjs$/);
        const moduleSource = await readFile(await react.path(), "utf8");
        assert.match(moduleSource, /export default function MotionWebComposition/);
        assert.match(moduleSource, /Warm Motion/);

        await page.getByRole("button", { name: "HTML", exact: true }).click();
        await html.fill('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><circle cx="30" cy="30" r="20" fill="#00ff99"/></svg>');
        await page.getByRole("button", { name: "CSS", exact: true }).click();
        await page.getByLabel("Edit CSS source and keyframes").fill("");
        await page.getByLabel("Export format").selectOption("svg");
        await page.getByText(/Does not convert HTML to SVG/).waitFor();
        const svgDownload = page.waitForEvent("download");
        await page.getByRole("button", { name: "Export", exact: true }).click();
        const svg = await svgDownload;
        assert.match(svg.suggestedFilename(), /\.svg$/);
        assert.match(await readFile(await svg.path(), "utf8"), /<circle.*r="20"/);
      }
    }
  } finally {
    await browser?.close();
    if (child) {
      child.kill();
      await closed;
    }
    await rm(workbench, { recursive: true, force: true });
  }
});
