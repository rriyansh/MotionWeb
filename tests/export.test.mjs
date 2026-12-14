import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { cp, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { chromium } from "playwright";
import { exportVideo, getDimensions } from "../lib/exporter.mjs";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const renderMedia = process.env.MOTIONWEB_TEST_RENDER === "1";

test("export sizes match the resolution and aspect ratio", () => {
  assert.deepEqual(getDimensions("16:9", "720p"), { width: 1280, height: 720 });
  assert.deepEqual(getDimensions("9:16", "1080p"), { width: 1080, height: 1920 });
  assert.deepEqual(getDimensions("1:1", "720p"), { width: 720, height: 720 });
  assert.deepEqual(getDimensions("16:9", "4k"), { width: 3840, height: 2160 });
});

async function workbench(run, env = {}, arrange) {
  const directory = await mkdtemp(join(tmpdir(), "motionweb-export-test-"));
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(directory, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(directory, "node_modules"), "junction");
    await arrange?.(directory);
    const child = spawn(process.execPath, ["server.mjs"], {
      cwd: directory,
      env: { ...process.env, PORT: "0", MOTIONWEB_HOST: "127.0.0.1", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const closed = once(child, "close");
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (value) => { stderr += value; });
    try {
      const address = await new Promise((fulfill, reject) => {
        let stdout = "";
        child.stdout.setEncoding("utf8").on("data", (chunk) => {
          stdout += chunk;
          const url = stdout.match(/Motion Web running at (http:\/\/\S+) /)?.[1];
          if (url) fulfill(url);
        });
        child.once("error", reject);
        void closed.then(([code]) => reject(new Error(`Server exited ${code}: ${stderr}`)), reject);
      });
      await run(address, directory, () => stderr);
    } finally {
      child.kill();
      await closed;
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const fixture = {
  // The script must not run: otherwise the blue component never animates.
  html: '<div id="box"></div><script>document.getElementById("box").remove()</script>',
  css: '#box{width:80px;height:80px;background:red;animation:phase 1s steps(1,end) both}@keyframes phase{0%{background:red}50%,100%{background:blue}}',
  duration: 1,
  fps: 30,
  resolution: "720p",
  aspectRatio: "1:1",
};

async function request(address, options) {
  const response = await fetch(new URL("/api/export/stream", address), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fixture, ...options }),
    signal: AbortSignal.timeout(90_000),
  });
  assert.equal(response.status, 200);
  return (await response.text()).split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)));
}

test("GIF defaults fit the renderer cap without accepting explicit 120 fps", { timeout: 15_000 }, async () => {
  // Validation should reach the cancellation guard, not reject an omitted FPS.
  await assert.rejects(exportVideo({
    ...fixture, format: "gif", fps: undefined, signal: AbortSignal.abort(),
  }), /Export cancelled/);

  const emptyCache = await mkdtemp(join(tmpdir(), "motionweb-gif-default-"));
  try {
    await workbench(async (address) => {
      const updated = await fetch(new URL("/api/settings", address), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultFps: 120 }),
      });
      assert.equal(updated.status, 200);
      const omitted = await request(address, { format: "gif", fps: undefined });
      assert.match(omitted.at(-1).error, /Chromium is missing/);
      const explicit = await request(address, { format: "gif", fps: 120 });
      assert.match(explicit.at(-1).error, /Frame rate must be an integer between 15 and 60/);
      const settings = await (await fetch(new URL("/api/settings", address))).json();
      assert.equal(settings.settings.defaultFps, 120);
    }, { MOTIONWEB_CHROMIUM_EXECUTABLE: join(emptyCache, "missing-chromium") });
  } finally {
    await rm(emptyCache, { recursive: true, force: true });
  }
});

test("missing explicit Chromium path gives setup help and leaves the server running", { timeout: 15_000 }, async () => {
  const emptyCache = await mkdtemp(join(tmpdir(), "motionweb-empty-playwright-cache-"));
  try {
    await workbench(async (address) => {
      const events = await request(address, { format: "html" });
      assert.deepEqual(events.at(-1), {
        type: "error",
        error: "Chromium is missing. Fix MOTIONWEB_CHROMIUM_EXECUTABLE and restart MotionWeb, or unset it to use automatic browser discovery.",
      });
      assert.equal(events.some((event) => event.type === "done"), false);
      assert.equal((await fetch(address)).status, 200);
    }, { MOTIONWEB_CHROMIUM_EXECUTABLE: join(emptyCache, "missing-chromium") });
  } finally {
    await rm(emptyCache, { recursive: true, force: true });
  }
});

test("invalid formats never produce a downloadable file", { timeout: 15_000 }, async () => {
  await workbench(async (address, directory) => {
    for (const options of [{ format: "../../not-a-format" }, { format: ["svg"] }, { resolution: ["720p"] }]) {
      const invalid = await request(address, options);
      assert.equal(invalid.at(-1).type, "error");
    }
    assert.equal((await readdir(directory)).includes("exports"), false);
  });
});

test("one export owns the renderer until it fails or disconnects", { timeout: 15_000 }, async () => {
  await workbench(async (address, directory) => {
    const controller = new AbortController();
    const response = await fetch(new URL("/api/export/stream", address), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fixture, format: "mp4" }),
      signal: controller.signal,
    });
    try {
      const reader = response.body.getReader();
      assert.match(Buffer.from((await reader.read()).value).toString(), /Renderer started/);
      assert.deepEqual(await request(address, { format: "html" }), [{
        type: "error",
        error: "Another export is running. Wait for it to finish, or cancel it in the tab that started it.",
      }]);
      assert.deepEqual(await readdir(directory).then((entries) =>
        entries.filter((name) => name === "unexpected-export")), []);
    } finally {
      controller.abort();
    }
    const deadline = Date.now() + 3000;
    let retried;
    do {
      retried = (await request(address, { format: "zip" })).at(-1);
      if (!retried.error.startsWith("Another export")) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    } while (Date.now() < deadline);
    assert.deepEqual(retried, { type: "error", error: "Fixture encoding failed" });
    assert.equal((await request(address, { format: "html" })).at(-1).type, "done");
  }, {}, async (directory) => {
    // Keep the HTTP route, back-pressure and disconnect handling real without
    // needing the opt-in media-render dependencies for this regression.
    await writeFile(join(directory, "lib", "exporter.mjs"), `
      import { writeFile } from "node:fs/promises";
      import { once } from "node:events";
      export const VOICE_OPTIONS = [];
      export const maxExportFps = () => 120;
      export const getDimensions = () => ({ width: 1, height: 1 });
      export const synthesizeVoiceoverPreview = () => {};
      export async function exportVideo({ format, signal, onProgress }) {
        if (format === "mp4") {
          onProgress({ stage: "Renderer started" });
          await once(signal, "abort");
          throw new Error("Fixture renderer cancelled");
        }
        if (format === "zip") throw new Error("Fixture encoding failed");
        await writeFile("unexpected-export", "");
        return { fileName: "fixture.html", format, duration: 1 };
      }
    `);
  });
});

test("SSE exports real MP4, WebM, GIF, and transparent PNG archive",
  { skip: !renderMedia, timeout: 360_000 }, async () => {
    await workbench(async (address, directory, stderr) => {
      const formats = [
        ["mp4", "h264", "720p", 720, 30],
        ["webm", "vp9", "1080p", 1080, 60],
        ["gif", "gif", "720p", 720, 30],
        ["png-sequence", null, "720p", 720, 30],
        ["mp4", "h264", "4k", 2160, 60, "16:9"],
      ];
      for (const [format, codec, resolution, size, fps, aspectRatio = "1:1"] of formats) {
        const messages = await request(address, { format, resolution, fps, aspectRatio });
        const result = messages.at(-1);
        assert.equal(result.type, "done", JSON.stringify(result) + stderr());
        const file = await fetch(new URL(result.downloadUrl, address));
        assert.equal(file.status, 200);
        const output = join(directory, "fixture-" + result.fileName);
        await writeFile(output, Buffer.from(await file.arrayBuffer()));
        if (codec) {
          const probe = await exec("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0",
            "-show_entries", "stream=codec_name,width,height,nb_read_frames", "-of", "json", output]);
          const [stream] = JSON.parse(probe.stdout).streams;
          assert.equal(stream.codec_name, codec);
          assert.equal(stream.width, aspectRatio === "16:9" ? 3840 : size);
          assert.equal(stream.height, size);
          assert.equal(Number(stream.nb_read_frames), fps);
        } else {
          const listing = await exec("unzip", ["-Z", "-1", output]);
          assert.equal(listing.stdout.trim().split("\n").length, 30);
          await exec("unzip", ["-q", output, "-d", join(directory, "png")]);
          const first = await readFile(join(directory, "png", "frame-000000.png"));
          const late = await readFile(join(directory, "png", "frame-000029.png"));
          assert.equal(first[25], 6, "PNG has an alpha channel");
          assert.notDeepEqual(first, late, "CSS animation actually advances between frames");
          async function pixel(frame, x, y) {
            const framePath = join(directory, "png", `frame-${String(frame).padStart(6, "0")}.png`);
            const { stdout } = await exec("ffmpeg", ["-v", "error", "-i", framePath, "-frames:v", "1",
              "-vf", `crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"],
              { encoding: "buffer" });
            return [...stdout];
          }
          assert.deepEqual(await pixel(0, 10, 10), [255, 0, 0, 255]);
          assert.deepEqual(await pixel(14, 10, 10), [255, 0, 0, 255]);
          assert.deepEqual(await pixel(15, 10, 10), [0, 0, 255, 255]);
          assert.equal((await pixel(0, 100, 100))[3], 0, "transparent pixels remain transparent");
        }
      }
      const saved = await readdir(join(directory, "exports"));
      assert.equal(saved.length, formats.length);
      assert.ok(saved.every((name) => !name.startsWith(".")));
    });
  });


test("disconnect cancels rendering and clears the staging directory",
  { skip: !renderMedia, timeout: 30_000 }, async () => {
    await workbench(async (address, directory) => {
      const controller = new AbortController();
      const response = await fetch(new URL("/api/export/stream", address), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fixture, format: "mp4", duration: 30 }),
        signal: controller.signal,
      });
      const reader = response.body.getReader();
      assert.match(Buffer.from((await reader.read()).value).toString(), /Launching deterministic renderer/);
      controller.abort();
      const storage = join(directory, "exports");
      for (let i = 0; i < 80; i++) {
        if ((await readdir(storage)).length === 0) return;
        await new Promise((resume) => setTimeout(resume, 100));
      }
      assert.deepEqual(await readdir(storage), []);
    });
  });

async function runInBrowser(check) {
  const browser = await chromium.launch({
    executablePath: process.env.MOTIONWEB_CHROMIUM_EXECUTABLE || undefined,
    headless: true,
  });
  try {
    const context = await browser.newContext();
    const requests = [];
    await context.route(/^https?:\//, (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    await check(page);
    assert.deepEqual(requests, [], "standalone output does not request remote resources");
  } finally {
    await browser.close();
  }
}

async function downloadSource(address, options) {
  const exported = (await request(address, options)).at(-1);
  assert.equal(exported.type, "done", JSON.stringify(exported));
  const response = await fetch(new URL(exported.downloadUrl, address));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /^attachment;/);
  return { filename: exported.fileName, source: await response.text() };
}

const inactiveSource = [
  '<h1 id="sample" onclick="globalThis.injected=true">MotionWeb source</h1>',
  '<script>globalThis.injected=true</script>',
  '<meta http-equiv="refresh" content="0;url=https://example.invalid/refresh">',
  '<img id="image" src="https://example.invalid/image.png">',
  '<a id="link" href="https://example.invalid/link">View</a>',
  '<p id="literal">`${globalThis.injected=true}`</p>',
].join("");

test("standalone HTML retains safe styling and strips active markup",
  { skip: !renderMedia, timeout: 30_000 }, async () => {
    await workbench(async (address) => {
      const downloaded = await downloadSource(address, {
        format: "html", html: inactiveSource, css: "#sample{color:rgb(192,0,0);background-image:url(https://example.invalid/from-css)}",
      });
      assert.match(downloaded.filename, /\.html$/);
      assert.match(downloaded.source, /default-src 'none'/);
      assert.doesNotMatch(downloaded.source, /<script|<meta http-equiv="refresh"|onclick=/i);
      await runInBrowser(async (page) => {
        await page.setContent(downloaded.source, { waitUntil: "load" });
        assert.equal(await page.locator("#sample").textContent(), "MotionWeb source");
        assert.equal(await page.locator("#sample").evaluate((element) => getComputedStyle(element).color), "rgb(192, 0, 0)");
        assert.equal(await page.locator("#link").getAttribute("href"), null);
        assert.equal(await page.locator("#image").getAttribute("src"), null);
        assert.equal(await page.evaluate(() => globalThis.injected), undefined);
      });
    });
  });

test("downloaded source mounts in a real React render with a sandboxed composition frame",
  { skip: !renderMedia, timeout: 30_000 }, async () => {
    assert.ok(process.env.MOTIONWEB_REACT_TEST_ROOT, "Set MOTIONWEB_REACT_TEST_ROOT to the test React install prefix.");
    await workbench(async (address) => {
      const downloaded = await downloadSource(address, {
        format: "react", html: inactiveSource, css: "#sample{color:rgb(0,64,192)}",
      });
      assert.match(downloaded.filename, /\.mjs$/);
      const directory = await mkdtemp(join(tmpdir(), "motionweb-react-test-"));
      try {
        await symlink(join(process.env.MOTIONWEB_REACT_TEST_ROOT, "node_modules"), join(directory, "node_modules"), "junction");
        const modulePath = join(directory, "motion.mjs");
        await writeFile(modulePath, downloaded.source);
        const { default: MotionWebComposition } = await import(pathToFileURL(modulePath).href);
        const require = createRequire(pathToFileURL(modulePath));
        const { createElement } = require("react");
        const { renderToStaticMarkup } = require("react-dom/server");
        const markup = renderToStaticMarkup(createElement(MotionWebComposition, { title: "Verified composition" }));
        assert.equal(globalThis.injected, undefined, "source text was not evaluated as a JS expression");
        await runInBrowser(async (page) => {
          await page.setContent(markup, { waitUntil: "load" });
          const iframe = page.locator("iframe");
          assert.equal(await iframe.getAttribute("sandbox"), "");
          assert.equal(await iframe.getAttribute("title"), "Verified composition");
          const embedded = page.frameLocator("iframe");
          const label = embedded.locator("#sample");
          assert.equal(await label.textContent(), "MotionWeb source");
          assert.equal(await label.evaluate((element) => getComputedStyle(element).color), "rgb(0, 64, 192)");
          assert.equal(await embedded.locator("#literal").textContent(), '`${globalThis.injected=true}`');
          assert.equal(await embedded.locator("#link").getAttribute("href"), null);
          assert.equal(await embedded.locator("#image").getAttribute("src"), null);
        });
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    });
  });

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60" width="100" height="60">'
  + '<defs><linearGradient id="fade"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#999"/></linearGradient></defs>'
  + '<rect id="tile" width="20" height="20" y="5" fill="url(#fade)"><animate attributeName="x" from="0" to="40" dur="1s"/></rect>'
  + '</svg>';

test("downloaded SVG renders and animates its verified vector elements in Chromium",
  { skip: !renderMedia, timeout: 30_000 }, async () => {
    await workbench(async (address) => {
      const downloaded = await downloadSource(address, { format: "svg", html: svg, css: "" });
      assert.match(downloaded.filename, /\.svg$/);
      await runInBrowser(async (page) => {
        await page.setContent(downloaded.source, { waitUntil: "load" });
        const tile = page.locator("#tile");
        assert.equal(await tile.getAttribute("fill"), "url(#fade)");
        assert.ok(Math.abs((await tile.boundingBox()).width - 20) < 0.01);
        const positions = await page.locator("svg").evaluate((element) => {
          element.pauseAnimations();
          const rect = element.querySelector("rect");
          element.setCurrentTime(0);
          const first = rect.x.animVal.value;
          element.setCurrentTime(0.5);
          return [first, rect.x.animVal.value];
        });
        assert.ok(Math.abs(positions[0]) < 0.01);
        assert.ok(Math.abs(positions[1] - 20) < 0.01, `Expected 20 on the SVG timeline, got ${positions[1]}`);
      });
    });
  });

test("SVG rejects HTML, stylesheets, external references, and event-driven animation",
  { skip: !renderMedia, timeout: 35_000 }, async () => {
    await workbench(async (address, directory) => {
      for (const [html, css, error] of [
        ["<div>Not an SVG</div>", "", /one root/],
        [svg, ".not-an-svg {}", /without separate CSS/],
        [svg.replace('viewBox="0 0 100 60"', 'viewBox="0 0 0x10 60"'), "", /valid viewBox/],
        [svg.replace("<defs>", "<style>rect{}</style><defs>"), "", /outside the supported vector subset/],
        [svg.replace("url(#fade)", "url(https://example.invalid/paint.svg#gradient)"), "", /reference only local IDs/],
        [svg.replace('dur="1s"', 'begin="click" dur="1s"'), "", /without event triggers/],
      ]) {
        const messages = await request(address, { format: "svg", html, css });
        assert.equal(messages.at(-1).type, "error");
        assert.match(messages.at(-1).error, error);
      }
      assert.deepEqual(await readdir(join(directory, "exports")), []);
    });
  });

test("SSE checks only declared geometry at actual sampled render-frame times",
  { skip: !renderMedia, timeout: 90_000 }, async () => {
    await workbench(async (address, directory) => {
      const scene = {
        html: '<main id="stage" data-motion-safe><div id="one" data-motion-safe data-motion-collision="ui"></div><div id="two" data-motion-safe data-motion-collision="ui"></div><div id="decor" data-motion-decoration data-motion-safe></div><div id="hidden" data-motion-safe></div><script>document.querySelector("#two").remove()</script></main>',
        css: '#stage{position:absolute;inset:0} #one,#two,#decor,#hidden{position:absolute;top:0;width:70px;height:70px} #one{left:20px} #two{left:100px;animation:move 1s steps(1,end) both} #decor,#hidden{left:-100px} #hidden{opacity:0} @keyframes move{0%{left:100px}25%,65%{left:30px}85%,100%{left:710px}}',
        fps: 15,
      };
      const strict = await request(address, { ...scene, geometryCheck: "strict" });
      assert.equal(strict.at(-1).type, "error");
      assert.match(strict.at(-1).error, /Geometry check failed at frame/);
      const initial = strict.find((e) => e.type === "geometry").report;
      const failing = strict.filter((e) => e.type === "geometry").at(-1).report;
      assert.deepEqual(initial, { timeMs: 0, width: 720, height: 720, layerCount: 3, truncated: false, issues: [], frame: 0, checkedFrames: 1, totalFrames: 15 });
      assert.equal(failing.issues[0].type, "collision");
      assert.deepEqual(await readdir(join(directory, "exports")), []);
      const report = await request(address, { ...scene, geometryCheck: "report" });
      const samples = report.filter((e) => e.type === "geometry").map((e) => e.report);
      assert.equal(samples.length, 9);
      assert.equal(samples.at(-1).timeMs, 933.33);
      assert.equal(report.at(-1).type, "done");
      assert.ok(samples.some((sample) => sample.issues.some((issue) => issue.type === "collision")));
      assert.ok(samples.some((sample) => sample.issues.some((issue) => issue.type === "overflow" && issue.layer === "two")));
      for (const invalid of [{ geometryCheck: {} }, { geometryCheck: "report", format: "html" }]) {
        assert.equal((await request(address, invalid)).at(-1).type, "error");
      }
    });
  });

test("strict geometry catches transient collisions between sampled report checkpoints",
  { skip: !renderMedia, timeout: 60_000 }, async () => {
    await workbench(async (address) => {
      const scene = {
        html: '<div id="one" data-motion-safe data-motion-collision="ui"></div><div id="two" data-motion-safe data-motion-collision="ui"></div>',
        css: '#one,#two{position:absolute;top:0;width:70px;height:70px} #one{left:0} #two{left:100px;animation:blip 1s steps(1,end) both} @keyframes blip{0%{left:100px}5%{left:30px}10%,100%{left:100px}}',
        fps: 15,
      };
      const sampled = await request(address, { ...scene, geometryCheck: "report" });
      assert.equal(sampled.at(-1).type, "done");
      assert.ok(sampled.filter((e) => e.type === "geometry").every(({ report }) => report.issues.length === 0));
      const strict = await request(address, { ...scene, geometryCheck: "strict" });
      assert.equal(strict.at(-1).type, "error");
      const { report } = strict.at(-2);
      assert.equal(report.frame, 1);
      assert.equal(report.checkedFrames, 2);
      assert.equal(report.timeMs, 66.67);
      assert.equal(report.issues[0].type, "collision");
      const clean = await request(address, { ...scene, css: scene.css.replace("left:30px", "left:130px"), geometryCheck: "strict" });
      assert.equal(clean.at(-1).type, "done");
      assert.equal(clean.at(-2).type, "progress");
      const checked = clean.filter((e) => e.type === "geometry").at(-1).report;
      assert.equal(checked.checkedFrames, checked.totalFrames);
    });
  });

test("geometry reports bounded HTML clipping and does not certify unmarked videos",
  { skip: !renderMedia, timeout: 60_000 }, async () => {
    await workbench(async (address) => {
      const scene = {
        html: '<div id="container" data-motion-safe><div id="content" data-motion-safe></div></div>',
        css: '#container{width:80px;height:120px;overflow:hidden} #content{width:100px;height:50px}',
        fps: 15,
      };
      const result = await request(address, { ...scene, geometryCheck: "strict" });
      assert.equal(result.at(-1).type, "error");
      assert.deepEqual(result.at(-2).report.issues, [
        { type: "clipping", layer: "container", axes: ["x"] },
        { type: "clipping", layer: "content", ancestor: "container", axes: ["x"] },
      ]);
      const decorative = await request(address, { ...scene, html: scene.html.replace('id="content"', 'id="content" data-motion-decoration'), geometryCheck: "strict" });
      assert.equal(decorative.at(-1).type, "done");
      const empty = await request(address, { html: '<main>Unmarked</main>', css: "", fps: 15, geometryCheck: "strict" });
      assert.match(empty.at(-1).error, /No visible declared layers/);
      assert.equal(empty.at(-2).report.checkedFrames, 15);
    });
  });
