import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = resolve(process.argv[2] || fileURLToPath(new URL("../", import.meta.url)));
const repetitions = Number(process.argv[3] || "3");
const onlyResolution = process.argv[4];
if (onlyResolution && !["720p", "4k"].includes(onlyResolution)) {
  throw new TypeError("The optional case must be 720p or 4k.");
}
if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 10) {
  throw new TypeError("Pass a repetition count from 1 to 10.");
}

const html = '<div class="stage"><div class="glow"></div><div class="card"><div class="bars"></div></div></div>';
const css = `
.stage { width: 100vw; height: 100vh; display: grid; place-items: center; overflow: hidden;
  background: linear-gradient(160deg, #0a1226, #244736 85%); }
.glow { position: absolute; inset: 10vh 6vw; border-radius: 20%; background: radial-gradient(ellipse, #3fe4b944, transparent 70%);
  animation: drift 1s linear both; }
.card { position: relative; width: 46vw; height: 48vh; border-radius: 3vmin; border: 0.4vmin solid #9abaaa;
  background: linear-gradient(80deg, #0f162d, #224b50); box-shadow: 0 3vmin 8vmin #050810aa;
  animation: drift 1s ease-in-out both; }
.bars { position: absolute; inset: 2vmin; border-radius: 2vmin;
  background: repeating-linear-gradient(90deg, #388b77 0 2vmin, #163e3b 2vmin 5vmin); }
@keyframes drift { from { transform: translateX(-21vw); opacity: 0.55; } to { transform: translateX(20vw); opacity: 1; } }`;

const temporary = await mkdtemp(join(tmpdir(), "motionweb-bench-"));
let child;
let closed;
const controller = new AbortController();
const stop = () => controller.abort(new Error("Benchmark cancelled."));
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
try {
  for (const name of ["lib", "public", "server.mjs"]) {
    await cp(join(root, name), join(temporary, name), { recursive: true });
  }
  await symlink(join(root, "node_modules"), join(temporary, "node_modules"), "junction");
  child = spawn(process.execPath, ["server.mjs"], {
    cwd: temporary,
    env: { ...process.env, PORT: "0", MOTIONWEB_HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  closed = once(child, "close");
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  const address = await new Promise((done, fail) => {
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
      const found = stdout.match(/Motion Web running at (http:\/\/\S+) /);
      if (found) done(found[1]);
    });
    child.once("error", fail);
    void closed.then(([code]) => fail(new Error(`Workbench exited ${code}: ${stderr}`)), fail);
  });

  for (const [resolution, fps, width, height] of [["720p", 60, 1280, 720], ["4k", 30, 3840, 2160]]) {
    if (onlyResolution && resolution !== onlyResolution) continue;
    const samples = [];
    for (let trial = 0; trial < repetitions; trial++) {
      const start = performance.now();
      const response = await fetch(new URL("/api/export/stream", address), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, css, format: "mp4", resolution, aspectRatio: "16:9", fps, duration: 1 }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]),
      });
      const events = (await response.text()).split("\n").filter((line) => line.startsWith("data: "))
        .map((line) => JSON.parse(line.slice(6)));
      const exported = events.at(-1);
      if (!response.ok || exported?.type !== "done") throw new Error(`Missing export: ${JSON.stringify(exported)} ${stderr}`);
      const download = await fetch(new URL(exported.downloadUrl, address));
      if (!download.ok) throw new Error(`Download HTTP ${download.status}`);
      const bytes = Buffer.from(await download.arrayBuffer());
      const seconds = Number(((performance.now() - start) / 1000).toFixed(3));
      const local = join(temporary, "verify.mp4");
      await writeFile(local, bytes);
      const ffprobe = await exec("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0",
        "-show_entries", "stream=codec_name,width,height,nb_read_frames", "-of", "json", local]);
      const [stream] = JSON.parse(ffprobe.stdout).streams;
      if (stream.codec_name !== "h264" || stream.width !== width || stream.height !== height
        || Number(stream.nb_read_frames) !== fps) throw new Error(`Unexpected artifact: ${ffprobe.stdout}`);
      samples.push(seconds);
      console.log(JSON.stringify({
        resolution, fps, seconds, trial: trial + 1, bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      }));
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    console.log(JSON.stringify({ resolution, fps, samples, medianSeconds: Number(median.toFixed(3)) }));
  }
} finally {
  process.removeListener("SIGINT", stop);
  process.removeListener("SIGTERM", stop);
  if (child) {
    child.kill();
    await closed;
  }
  await rm(temporary, { recursive: true, force: true });
}
