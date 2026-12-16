import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));

test("editor starts on loopback and serves a template without API keys", { timeout: 15_000 }, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-test-"));
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(workbench, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(workbench, "node_modules"), "junction");

    const child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench,
      env: { PORT: "0" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const closed = once(child, "close");
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    try {
      const address = await new Promise((resolveAddress, rejectAddress) => {
        let stdout = "";
        child.stdout.setEncoding("utf8").on("data", (chunk) => {
          stdout += chunk;
          const match = stdout.match(/Motion Web running at (http:\/\/\S+) /);
          if (match) resolveAddress(new URL(match[1]));
        });
        child.once("error", rejectAddress);
        void closed.then(([code]) => rejectAddress(new Error("Server exited (" + code + "): " + stderr)), rejectAddress);
      });
      assert.equal(address.hostname, "127.0.0.1");
      assert.ok(Number(address.port) > 0);
      const response = await fetch(new URL("/api/state", address));
      assert.equal(response.status, 200);
      const state = await response.json();
      assert.ok(state.project.id);
      assert.ok(state.project.html.length > 0);
      assert.ok(state.templates.length > 0);
      const stateCompressed = await fetch(new URL("/api/state", address), { headers: { "Accept-Encoding": "gzip" } });
      const stateIdentity = await fetch(new URL("/api/state", address), { headers: { "Accept-Encoding": "identity" } });
      assert.equal(stateCompressed.headers.get("content-encoding"), "gzip");
      assert.equal(stateCompressed.headers.get("cache-control"), "no-store");
      assert.match(stateCompressed.headers.get("vary"), /Accept-Encoding/i);
      assert.equal(stateIdentity.headers.get("content-encoding"), null);
      assert.deepEqual(await stateCompressed.json(), await stateIdentity.json());
      const startupResponse = await fetch(new URL("/api/state?view=workbench", address), {
        headers: { "Accept-Encoding": "gzip" },
      });
      assert.equal(startupResponse.headers.get("content-encoding"), "gzip");
      assert.equal(startupResponse.headers.get("cache-control"), "no-store");
      const startupState = await startupResponse.json();
      assert.deepEqual(Object.keys(startupState).sort(), ["project", "settings", "voices"]);
      assert.deepEqual(startupState.project, state.project);
      assert.deepEqual(startupState.voices, state.voices);
      const { resolution, defaultFps, ai } = state.settings;
      assert.deepEqual(startupState.settings, { resolution, defaultFps, ai });
      assert.ok(Number(startupResponse.headers.get("content-length")) < Number(stateCompressed.headers.get("content-length")));
      assert.match(await (await fetch(address)).text(), /type \/script Hook/);
      const generate = (payload) => fetch(new URL("/api/chat/stream", address), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      for (const invalid of [
        { message: "test", duration: "1" }, { message: "test", duration: 31 },
        { message: "test", fps: 23 }, { message: "test", aspectRatio: "100:1" },
        { message: "x".repeat(12_001) },
        { message: "/script Hello", reference: { dataUrl: "data:image/png;base64,AA==" } },
      ]) {
        assert.equal((await generate(invalid)).status, 400);
      }
      const result = await generate({
        message: "/script Hello <img src=x> | See you soon", duration: 7, aspectRatio: "9:16",
      });
      assert.equal(result.status, 200);
      assert.match(result.headers.get("content-type"), /text\/event-stream/);
      const events = (await result.text()).trim().split("\n\n")
        .map((chunk) => JSON.parse(chunk.slice(6)));
      assert.equal(events.at(-1).type, "done");
      const generated = events.at(-1).project;
      assert.match(generated.html, /Hello &lt;img src=x&gt;/);
      assert.doesNotMatch(generated.html, /<img/);
      assert.match(generated.css, /animation-delay: 3.5000s/);
      assert.equal(generated.voiceover, "Hello <img src=x>\nSee you soon");
      assert.equal(generated.duration, 7);
      assert.equal(generated.aspectRatio, "9:16");
      assert.equal(generated.canUndo, true);

      const post = (url, body) => fetch(new URL(url, address), {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const save = (project, html) => post("/api/code", {
        projectId: project.id, revision: project.revision, html,
      });
      const latest = async () => (await (await fetch(new URL("/api/state", address))).json()).project;
      assert.equal((await post("/api/code", { html: "legacy unbound draft" })).status, 400);
      assert.match(generated.revision, /^[a-f0-9]{64}$/);
      const saved = await save(generated, "<h1>Tab one saved</h1>");
      assert.equal(saved.status, 200);
      const updated = (await saved.json()).project;
      assert.notEqual(updated.revision, generated.revision);
      const secondTab = await save(generated, "<h1>Stale edit</h1>");
      assert.equal(secondTab.status, 409);
      assert.match((await secondTab.json()).error, /Your draft was not saved/);
      assert.equal((await latest()).html, updated.html);
      // Simulate a stop between the atomic project write and the later index write.
      const indexPath = join(workbench, "projects", "index.json");
      const previousIndex = await readFile(indexPath, "utf8");
      const other = (await (await post("/api/projects", { name: "Second project" })).json()).project;
      const otherPath = join(workbench, "projects", other.id + ".json");
      const savedBytes = await readFile(otherPath, "utf8");
      await writeFile(indexPath, previousIndex);
      const catalogue = await (await fetch(new URL("/api/projects", address))).json();
      assert.equal(catalogue.activeId, generated.id, "recovery does not switch the open project");
      assert.deepEqual(catalogue.projects.map(p => p.id).sort(), [generated.id, other.id].sort());
      assert.equal(await readFile(otherPath, "utf8"), savedBytes, "saved scene remains byte-for-byte intact");
      const recoveredIndex = JSON.parse(await readFile(indexPath, "utf8"));
      assert.deepEqual(recoveredIndex.projects, catalogue.projects, "recovery persists to the index");
      assert.equal((await post(`/api/projects/${other.id}/select`, {})).status, 200);
      assert.notEqual(other.id, generated.id);
      assert.equal((await save(updated, "<h1>Wrong project</h1>")).status, 409);
      assert.equal((await latest()).html, other.html);
      assert.equal((await post(`/api/projects/${generated.id}/select`, {})).status, 200);
      assert.equal((await save(updated, "<h1>Fresh retry</h1>")).status, 200);
      assert.equal((await latest()).html, "<h1>Fresh retry</h1>");

      // Simulate the file being unlinked before deletion can update the index.
      assert.equal((await post(`/api/projects/${other.id}/select`, {})).status, 200);
      await rm(otherPath);
      const afterDeletion = await fetch(new URL("/api/projects", address));
      assert.equal(afterDeletion.status, 200);
      const remaining = await afterDeletion.json();
      assert.equal(remaining.activeId, generated.id);
      assert.deepEqual(remaining.projects.map(p => p.id), [generated.id]);
      assert.equal((await latest()).html, "<h1>Fresh retry</h1>");

      // A normal browser gets a compressed shell; direct identity clients still work.
      const compressed = await fetch(address, { headers: { "Accept-Encoding": "gzip" } });
      const identity = await fetch(address, { headers: { "Accept-Encoding": "identity" } });
      assert.equal(compressed.headers.get("content-encoding"), "gzip");
      assert.match(compressed.headers.get("vary"), /Accept-Encoding/i);
      assert.equal(identity.headers.get("content-encoding"), null);
      assert.equal(await compressed.text(), await identity.text());

      // The initial sandbox needs the same measurement module on cold and cached loads.
      const geometryUrl = new URL("/layout-geometry.mjs", address);
      const [gzipModule, rawModule] = await Promise.all([
        fetch(geometryUrl, { headers: { "Accept-Encoding": "gzip" } }),
        fetch(geometryUrl, { headers: { "Accept-Encoding": "gzip;q=0, identity" } }),
      ]);
      assert.equal(gzipModule.status, 200);
      assert.equal(rawModule.status, 200);
      assert.match(gzipModule.headers.get("content-type"), /javascript/i);
      assert.equal(gzipModule.headers.get("content-encoding"), "gzip");
      assert.equal(rawModule.headers.get("content-encoding"), null);
      assert.match(gzipModule.headers.get("vary"), /Accept-Encoding/i);
      assert.ok(Number(gzipModule.headers.get("content-length")) < Number(rawModule.headers.get("content-length")));
      assert.equal(await gzipModule.text(), await rawModule.text());
      const cachedModule = await fetch(geometryUrl, {
        cache: "force-cache",
        headers: { "Accept-Encoding": "gzip", "If-None-Match": gzipModule.headers.get("etag") },
      });
      assert.equal(cachedModule.status, 304);
      assert.match(cachedModule.headers.get("vary"), /Accept-Encoding/i);

      if (process.env.MOTIONWEB_BROWSER_TEST === "1") {
        const { chromium } = await import("playwright");
        const browser = await chromium.launch({
          executablePath: process.env.MOTIONWEB_TEST_CHROMIUM || undefined,
          args: ["--no-sandbox"],
        });
        try {
          const page = await browser.newPage();
          await page.addInitScript(() => {
            const request = window.requestAnimationFrame.bind(window);
            window.frameCallbacksForTest = 0;
            window.requestAnimationFrame = cb => request(time => {
              window.frameCallbacksForTest++;
              return cb(time);
            });
          });
          await fetch(new URL("/api/reset", address), { method: "POST" });
          const external = [];
          page.on("request", request => {
            if (new URL(request.url()).origin !== address.origin && /^https?:/.test(request.url())) external.push(request.url());
          });
          await page.goto(address.href);
          const preview = page.frameLocator("#previewFrame");
          const title = page.getByLabel("Starter title", { exact: true });
          await title.fill("Spring & summer");
          await page.getByRole("button", { name: "Apply title", exact: true }).click();
          await preview.getByRole("heading", { name: "Spring & summer", exact: true }).waitFor({ state: "attached" });
          const savedTitle = await (await fetch(new URL("/api/state", address))).json();
          assert.match(savedTitle.project.html, /Spring &amp; summer/);
          await page.getByRole("button", { name: "Undo", exact: true }).click();
          await preview.getByRole("heading", { name: "Precision in Motion.", exact: true }).waitFor({ state: "attached" });
          assert.equal(await title.inputValue(), "Precision in Motion.");
          await page.getByRole("button", { name: "Pause", exact: true }).click();
          const previewBody = preview.locator("body");
          await previewBody.evaluate(() => new Promise(resolve => setTimeout(resolve, 75)));
          const pausedFrames = await previewBody.evaluate(() => window.frameCallbacksForTest);
          await previewBody.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)));
          assert.equal(await previewBody.evaluate(() => window.frameCallbacksForTest), pausedFrames);
          await page.getByRole("button", { name: "Play", exact: true }).click();
          await previewBody.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)));
          assert.ok(await previewBody.evaluate(() => window.frameCallbacksForTest) > pausedFrames);
          assert.deepEqual(external, []);

          await page.locator("#promptInput").fill("/script Browser hook | Browser caption | Browser CTA");
          await page.locator("#promptInput").press("Enter");
          await page.getByText(/Created an editable 3-beat script/).waitFor();
          assert.equal(await page.locator("#voiceoverInput").inputValue(),
            "Browser hook\nBrowser caption\nBrowser CTA");
          const frame = page.frameLocator("#previewFrame");
          const scene = frame.locator(".kinetic-script");
          await page.locator("#promptInput").fill("/script Business rollout | Approval received");
          await page.locator("#promptInput").press("Enter");
          await frame.getByText("Approval received", { exact: true }).waitFor({ state: "attached" });
          assert.equal(await scene.evaluate(el => getComputedStyle(el).backgroundImage), "none");
          assert.equal(await scene.evaluate(el => getComputedStyle(el).color), "rgb(249, 248, 245)");

          await page.setViewportSize({ width: 393, height: 852 });
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.locator("#promptInput").fill("/script Café launch | Open tomorrow");
          await page.locator("#promptInput").press("Enter");
          await frame.getByText("Open tomorrow", { exact: true }).waitFor({ state: "visible" });
          assert.match(await scene.evaluate(el => getComputedStyle(el).backgroundImage), /linear-gradient/);
          assert.deepEqual(await frame.locator(".kinetic-beat").evaluateAll(nodes =>
            nodes.map(el => [getComputedStyle(el).animationName, getComputedStyle(el).opacity])),
            [["none", "1"], ["none", "1"]]);
          assert.deepEqual(await frame.locator(".kinetic-beat").allTextContents(), ["Café launch", "Open tomorrow"]);
          await page.getByRole("button", { name: "HTML", exact: true }).click();
          const draft = page.getByLabel("Edit HTML source");
          await draft.fill("<h1>Keep these unsaved changes</h1>");
          const browserRevision = await latest();
          assert.equal((await save(browserRevision, "<h1>Saved elsewhere</h1>")).status, 200);
          const conflict = page.waitForEvent("dialog").then(async (dialog) => {
            const message = dialog.message();
            await dialog.accept();
            return message;
          });
          await page.locator("#applyHtmlBtn").click();
          assert.match(await conflict, /Your draft was not saved/);
          assert.equal(await draft.inputValue(), "<h1>Keep these unsaved changes</h1>");
          assert.equal((await latest()).html, "<h1>Saved elsewhere</h1>");
        } finally {
          await browser.close();
        }
      }
      assert.equal(state.settings.resolution, "720p");
      assert.equal(state.settings.defaultFps, 30);
      const editor = await fetch(address);
      assert.equal(editor.status, 200);
      assert.equal(editor.headers.get("x-powered-by"), null);
      assert.match(editor.headers.get("content-security-policy"), /frame-ancestors 'none'/);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const settingsUrl = new URL("/api/settings", address);
      const reject = await fetch(settingsUrl, {
        method: "POST",
        headers: { Origin: "https://example.invalid", "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(reject.status, 403);
      assert.equal(reject.headers.get("access-control-allow-origin"), null);
      const fromStudio = await fetch(settingsUrl, {
        method: "POST",
        headers: { Origin: address.origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
        body: JSON.stringify({ defaultFps: 120 }),
      });
      assert.equal(fromStudio.status, 200);
      assert.equal((await fromStudio.json()).settings.defaultFps, 120);
      assert.equal((await (await fetch(settingsUrl)).json()).settings.defaultFps, 120);
    } finally {
      child.kill();
      await closed;
    }
  } finally {
    await rm(workbench, { recursive: true, force: true });
  }
});
