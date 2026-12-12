import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { getDimensions } from "../lib/exporter.mjs";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const renderMedia = process.env.MOTIONWEB_TEST_RENDER === "1";

test("export sizes match the resolution and aspect ratio", () => {
  assert.deepEqual(getDimensions("16:9", "720p"), { width: 1280, height: 720 });
  assert.deepEqual(getDimensions("9:16", "1080p"), { width: 1080, height: 1920 });
  assert.deepEqual(getDimensions("1:1", "720p"), { width: 720, height: 720 });
  assert.deepEqual(getDimensions("16:9", "4k"), { width: 3840, height: 2160 });
});

async function workbench(run) {
  const directory = await mkdtemp(join(tmpdir(), "motionweb-export-test-"));
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(directory, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(directory, "node_modules"), "junction");
    const child = spawn(process.execPath, ["server.mjs"], {
      cwd: directory,
      env: { ...process.env, PORT: "0", MOTIONWEB_HOST: "127.0.0.1" },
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

test("HTML export keeps a restrictive document CSP, preserves CSS, and is downloadable", { timeout: 30_000 }, async () => {
  await workbench(async (address, directory) => {
    const messages = await request(address, { format: "html" });
    const result = messages.at(-1);
    assert.equal(result.type, "done");
    assert.equal(result.format, "html");
    assert.ok(result.fileName.endsWith(".html"));
    const file = await fetch(new URL(result.downloadUrl, address));
    assert.equal(file.status, 200);
    assert.match(file.headers.get("content-disposition"), /^attachment;/);
    const source = await file.text();
    assert.match(source, /Content-Security-Policy/);
    assert.match(source, /default-src 'none'/);
    assert.match(source, /@keyframes phase/);
    assert.deepEqual(await readdir(join(directory, "exports")), [result.fileName]);
    const invalid = await request(address, { format: "../../not-a-format" });
    assert.equal(invalid.at(-1).type, "error");
    assert.deepEqual(await readdir(join(directory, "exports")), [result.fileName]);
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
