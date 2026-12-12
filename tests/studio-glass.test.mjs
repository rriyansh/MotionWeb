import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { chromium } from "playwright";
import { getTemplateById, TEMPLATES } from "../lib/templates.mjs";
import { studioGlassScene } from "../lib/studio-glass.mjs";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const enabled = process.env.MOTIONWEB_TEST_RENDER === "1";

test("Studio Glass is optional, has bounded editable tokens, and embeds an original still", () => {
  assert.equal(TEMPLATES[0].id, "motion-web-intro");
  const template = getTemplateById("studio-glass");
  assert.equal(template.duration, 8);
  const b64 = template.html.match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/)?.[1];
  const image = Buffer.from(b64 || "", "base64");
  assert.equal(image.toString("ascii", 0, 4), "RIFF");
  assert.equal(image.toString("ascii", 8, 12), "WEBP");
  assert(image.length < 90_000);
  assert.match(template.html, /alt="A champagne glass ring/);
  assert.doesNotMatch(template.html, /<script|https?:\/\//i);
  assert.match(studioGlassScene({ duration: 50 }).css, /--sg-duration: 30s/);
  assert.match(studioGlassScene({ duration: NaN }).css, /--sg-duration: 8s/);
});

test("Studio Glass template previews and renders with reserved media and non-colliding copy", {
  skip: !enabled, timeout: 120_000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), "motionweb-glass-test-"));
  let child, closed, browser;
  try {
    for (const file of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, file), join(directory, file), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(directory, "node_modules"), "junction");
    child = spawn(process.execPath, ["server.mjs"], {
      cwd: directory, env: { ...process.env, PORT: "0", MOTIONWEB_HOST: "127.0.0.1" }, stdio: ["ignore", "pipe", "pipe"],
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
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    page.setDefaultTimeout(10000);
    const offOrigin = [];
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.route("**/*", (route) => {
      if (route.request().url().startsWith(address) || route.request().url().startsWith("data:")) return route.continue();
      // The pre-existing workbench font request is not part of the template.
      if (route.request().frame() !== page.mainFrame()) offOrigin.push(route.request().url());
      return route.abort();
    });
    await page.goto(address);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.locator("#newProjectTemplate").selectOption("studio-glass");
    await page.getByRole("button", { name: "New Project", exact: true }).click();
    const iframe = page.frameLocator("#previewFrame");
    const stage = iframe.locator(".sg-stage");
    await stage.waitFor();
    await page.locator("#closeSettingsBtn").click();
    const observed = [];
    for (const ratio of ["16:9", "1:1", "9:16"]) {
      await page.locator(`.ratio-btn[data-ratio="${ratio}"]`).click();
      await stage.waitFor();
      await iframe.locator(".sg-media img").evaluate((image) => image.decode());
      const expected = { "16:9": 16 / 9, "1:1": 1, "9:16": 9 / 16 }[ratio];
      await page.waitForFunction((ratio) => {
        const frame = document.querySelector("#previewFrame");
        return Math.abs(frame.offsetWidth / frame.offsetHeight - ratio) < 0.012;
      }, expected);
      const output = await stage.evaluate((element) => {
        const doc = element.ownerDocument;
        const stage = element.getBoundingClientRect();
        const image = doc.querySelector(".sg-media img");
        const media = image.parentElement;
        const grid = doc.querySelector(".sg-content");
        const animations = doc.getAnimations();
        const checks = [];
        let matrixStart;
        let matrixEnd;
        for (const at of [0, 450, 1200, 4400, 7900]) {
          animations.forEach((animation) => { animation.pause(); animation.currentTime = at; });
          media.getBoundingClientRect();
          const imageMatrix = getComputedStyle(image).transform;
          if (at === 0) matrixStart = imageMatrix;
          if (at === 4400) matrixEnd = imageMatrix;
          const boxes = [...doc.querySelectorAll('[data-motion-collision="composition"]')].map((el) => el.getBoundingClientRect());
          const layers = [...doc.querySelectorAll("[data-motion-safe]")].map((el) => el.getBoundingClientRect());
          const margin = stage.width * 0.05;
          const inBounds = layers.every((b) => b.left >= margin && b.right <= stage.right - margin &&
            b.top >= stage.height * 0.05 && b.bottom <= stage.bottom - stage.height * 0.05);
          const noCollision = boxes.every((a, i) => boxes.slice(i + 1).every((b) => !(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)));
          checks.push({ inBounds, noCollision, offenders: !inBounds ? layers.filter((b) => b.top < stage.height * 0.05 || b.bottom > stage.bottom - stage.height * 0.05).map((b) => [b.top, b.bottom, stage.height]) : [], width: media.clientWidth, height: media.clientHeight });
        }
        return { checks, imageWidth: image.naturalWidth, portrait: getComputedStyle(grid).gridTemplateColumns.split(" ").length === 1,
          animated: matrixStart !== matrixEnd, embedded: image.src.startsWith("data:image/webp;base64,") };
      });
      assert.equal(output.imageWidth, 1024);
      assert.equal(output.embedded, true);
      assert.equal(output.animated, true);
      assert.equal(output.portrait, ratio !== "16:9");
      assert(output.checks.every((check) => check.inBounds && check.noCollision), JSON.stringify({ ratio, output }));
      assert(output.checks.every((check) => check.width === output.checks[0].width && check.height === output.checks[0].height));
      if (process.env.MOTIONWEB_GLASS_CAPTURE_DIR) {
        await stage.screenshot({ path: join(process.env.MOTIONWEB_GLASS_CAPTURE_DIR, `studio-glass-${ratio.replace(":", "x")}.png`) });
      }
      observed.push(ratio);
    }
    assert.equal(observed.length, 3);
    assert.deepEqual(offOrigin, []);
    assert.deepEqual(pageErrors, []);

    const response = await page.request.post(address + "/api/export/stream", {
      data: { format: "mp4", duration: 1, fps: 15, aspectRatio: "9:16", resolution: "720p" },
    });
    const events = (await response.text()).split("\n").filter(line => line.startsWith("data: ")).map(line => JSON.parse(line.slice(6)));
    const result = events.at(-1);
    assert.equal(result.type, "done", JSON.stringify(result));
    const file = join(directory, "glass.mp4");
    await writeFile(file, await (await page.request.get(address + result.downloadUrl)).body());
    const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,nb_frames", "-of", "json", file]);
    const [{ codec_name, width, height, nb_frames }] = JSON.parse(stdout).streams;
    assert.deepEqual([codec_name, width, height, Number(nb_frames)], ["h264", 720, 1280, 15]);
  } finally {
    await browser?.close();
    child?.kill();
    if (closed) await closed;
    await rm(directory, { recursive: true, force: true });
  }
});
