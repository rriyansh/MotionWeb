import { scheduleFrames } from "../public/timeline.mjs";
import { loadTimelineKernel } from "./timeline-kernel.mjs";
import { measureMotionGeometry } from "../public/layout-geometry.mjs";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import { chromium } from "playwright";
import { createFrameCapture } from "./frame-capture.mjs";
import { openFrameZip } from "./frame-zip.mjs";
import { ensureStorageDir } from "./settings.mjs";
import { buildExportDocument, buildSourceExport, SOURCE_EXTENSIONS } from "./source-export.mjs";

import { encodeWav, synthesizeTrack, validateAudioCues } from "../public/audio-studio.mjs";

export const VOICE_OPTIONS = [
  { id: "slt", label: "SLT · English" },
  { id: "kal", label: "KAL · English" },
  { id: "rms", label: "RMS · English" },
  { id: "awb", label: "AWB · English" },
];

const execute = promisify(execFile);
const BASE_HEIGHT = { "720p": 720, "1080p": 1080, "4k": 2160 };
const EXTENSIONS = { mp4: "mp4", webm: "webm", gif: "gif", "png-sequence": "zip", ...SOURCE_EXTENSIONS };
let isExportRunning = false;

function encoderBinary() {
  return process.env.MOTIONWEB_FFMPEG || (ffmpegPath && existsSync(ffmpegPath) ? ffmpegPath : "ffmpeg");
}

export function getDimensions(aspectRatio, resolution = "720p") {
  const height = Object.hasOwn(BASE_HEIGHT, resolution) ? BASE_HEIGHT[resolution] : 720;
  const width = (height * 16) / 9;
  if (aspectRatio === "9:16") return { width: height, height: width };
  if (aspectRatio === "1:1") return { width: height, height };
  return { width, height };
}

function boundedNumber(value, min, max, label, integer = false) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) {
    throw new Error(`${label} must be a number between ${min} and ${max}.`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    throw new Error(`${label} must be ${integer ? "an integer" : "a number"} between ${min} and ${max}.`);
  }
  return number;
}

function validate(input) {
  const { aspectRatio, format, resolution, html, css, voiceover, audioCues } = input;
  if (!["16:9", "9:16", "1:1"].includes(aspectRatio)) throw new Error("Unsupported aspect ratio.");
  if (typeof format !== "string" || !Object.hasOwn(EXTENSIONS, format)) throw new Error("Unsupported export format.");
  if (typeof resolution !== "string" || !Object.hasOwn(BASE_HEIGHT, resolution)) throw new Error("Unsupported export resolution.");
  if (typeof html !== "string" || typeof css !== "string" || Buffer.byteLength(html) + Buffer.byteLength(css) > 5_000_000) {
    throw new Error("Export requires HTML and CSS within the 5 MB composition limit.");
  }
  if (typeof voiceover !== "string") throw new Error("Voiceover must be text.");
  const cleanVoiceover = voiceover.trim();
  if (cleanVoiceover.length > 4000) throw new Error("Voiceover needs at most 4000 characters.");
  const duration = boundedNumber(input.duration, 1, 30, "Duration");
  const cues = validateAudioCues(audioCues, duration);
  if ((cleanVoiceover || cues.length) && !["mp4", "webm"].includes(format)) {
    throw new Error("Audio exporting is available in MP4 and WebM.");
  }
  return { duration, cues,
    fps: boundedNumber(input.fps, 15, format === "gif" ? 60 : 120, "Frame rate", true),
    cleanVoiceover };
}

async function generateVoiceoverFile(text, voice, audioPath, encoder, signal) {
  if (typeof text !== "string" || !text.trim() || text.length > 4000) {
    throw new Error("Voiceover needs 1 to 4000 characters of text.");
  }
  const safeVoice = VOICE_OPTIONS.some((entry) => entry.id === voice) ? voice : "slt";
  const cwd = path.dirname(audioPath);
  await fs.writeFile(path.join(cwd, "narration.txt"), text.trim(), "utf8");
  try {
    await execute(encoder, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
      `flite=textfile=narration.txt:voice=${safeVoice}`, "-t", "30", audioPath],
      { cwd, signal, timeout: 30_000, maxBuffer: 100_000 });
  } catch {
    signal?.throwIfAborted();
    throw new Error("Offline narration needs an FFmpeg build with the flite filter. Sound effects do not need flite.");
  }

  // FFmpeg's null output probes actual media without depending on a separate ffprobe binary.
  let diagnostics = "";
  try {
    ({ stderr: diagnostics } = await execute(encoder, ["-hide_banner", "-i", audioPath, "-f", "null", "-"],
      { signal, timeout: 10_000, maxBuffer: 100_000 }));
  } catch {
    signal?.throwIfAborted();
  }
  const match = diagnostics.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

export async function synthesizeVoiceoverPreview({ text, voice = "slt" }) {
  const working = await fs.mkdtemp(path.join(os.tmpdir(), "motionweb-narration-"));
  const audioPath = path.join(working, "narration.mp3");
  try {
    const durationSeconds = await generateVoiceoverFile(text, voice, audioPath, encoderBinary());
    return { buffer: await fs.readFile(audioPath), durationSeconds };
  } finally {
    await fs.rm(working, { recursive: true, force: true });
  }
}

function startEncoder(binary, format, rate, duration, temporaryOutput, audioPath) {
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-threads", "2",
    "-f", "image2pipe", "-c:v", "png", "-framerate", String(rate), "-i", "pipe:0"];
  if (audioPath) {
    args.push("-i", audioPath, "-map", "0:v:0", "-map", "1:a:0",
      "-af", "apad", "-t", String(duration), "-c:a", format === "webm" ? "libopus" : "aac", "-b:a", "128k");
  } else {
    args.push("-an");
  }
  if (format === "mp4") {
    args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-preset", "veryfast", "-crf", "18");
  } else if (format === "webm") {
    args.push("-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-deadline", "realtime", "-cpu-used", "5", "-crf", "28", "-b:v", "0");
  } else {
    args.push("-filter_complex_threads", "1", "-filter_complex",
      "[0:v]split[p][v];[p]palettegen=stats_mode=single[pal];[v][pal]paletteuse=new=1:dither=none", "-loop", "0");
  }

  const child = spawn(binary, [...args, "-threads", "2", temporaryOutput], { stdio: ["pipe", "ignore", "pipe"] });
  let diagnostics = "";
  child.stderr.setEncoding("utf8").on("data", (text) => { diagnostics = (diagnostics + text).slice(-600); });
  // Stdin errors have their own listener; write callbacks surface them to the rendering loop.
  child.stdin.on("error", () => {});
  const result = new Promise((resolve) => {
    child.once("error", (error) => resolve({ error }));
    child.once("close", (code) => resolve({ code }));
  });
  function assertSuccess(status) {
    if (status.error) throw new Error(`Unable to start FFmpeg: ${status.error.message}`);
    if (status.code !== 0) throw new Error(`FFmpeg exited (${status.code}): ${diagnostics}`);
  }
  return {
    async write(frame) {
      await Promise.race([
        new Promise((resolve, reject) => child.stdin.write(frame, (error) => error ? reject(error) : resolve())),
        result.then((status) => {
          assertSuccess(status);
          throw new Error("FFmpeg ended before all frames were delivered.");
        }),
      ]);
    },
    async finish() {
      child.stdin.end();
      assertSuccess(await result);
    },
    async close() {
      child.stdin.destroy();
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      await result;
    },
  };
}

export async function exportVideo({
  html,
  css,
  aspectRatio = "16:9",
  duration = 12,
  fps = 120,
  resolution = "720p",
  format = "mp4",
  voiceover = "",
  voice = "slt",
  audioCues = [],
  geometryCheck = "off",
  onGeometry,
  onProgress,
  signal,
}) {
  if (isExportRunning) throw new Error("An export is already in progress. Wait for it to finish or cancel it first.");
  if (!["off", "report", "strict"].includes(geometryCheck)) {
    throw new Error('Geometry check must be "off", "report", or "strict".');
  }
  if (geometryCheck !== "off" && Object.hasOwn(SOURCE_EXTENSIONS, format)) {
    throw new Error("Geometry checks are only supported for rendered media, not source exports.");
  }
  const options = validate({ html, css, aspectRatio, duration, fps, resolution, format, voiceover, audioCues });
  const { duration: safeDuration } = options;
  const { fps: safeFps, cleanVoiceover, cues } = options;
  const { width, height } = getDimensions(aspectRatio, resolution);

  isExportRunning = true;
  const controller = new AbortController();
  const wallClock = setTimeout(() => controller.abort(new Error("Export exceeded the 15-minute time limit.")), 900_000);
  wallClock.unref();
  const abort = () => controller.abort(new Error("Export cancelled."));
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const job = controller.signal;
  let working;
  let browser;
  let encoder;
  let zip;
  const stop = () => {
    void browser?.close().catch(() => {});
    void encoder?.close().catch(() => {});
  };
  job.addEventListener("abort", stop, { once: true });

  async function openIsolatedPage() {
    job.throwIfAborted();
    const executablePath = process.env.MOTIONWEB_CHROMIUM_EXECUTABLE || undefined;
    try {
      browser = await chromium.launch({
        headless: true,
        executablePath,
        args: ["--disable-dev-shm-usage", "--font-render-hinting=none"],
      });
    } catch (error) {
      job.throwIfAborted();
      // Playwright checks its versioned headless-shell path when there is no override.
      // Don't turn missing system libraries or browser crashes into install advice.
      if (error instanceof Error && /executable doesn't exist at\b/i.test(error.message)) {
        const nextStep = executablePath
          ? "Fix MOTIONWEB_CHROMIUM_EXECUTABLE and restart MotionWeb, or unset it and run npm run setup:browser."
          : "Run npm run setup:browser in the MotionWeb folder, then retry. You can leave MotionWeb running.";
        throw new Error(`Chromium is missing. ${nextStep}`, { cause: error });
      }
      throw error;
    }
    job.throwIfAborted();
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      javaScriptEnabled: false,
      serviceWorkers: "block",
      offline: true,
    });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    return page;
  }

  try {
    job.throwIfAborted();
    const storage = ensureStorageDir();
    working = await fs.mkdtemp(path.join(storage, ".motionweb-job-"));
    const extension = EXTENSIONS[format];
    const fileName = `motion-web-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}.${extension}`;
    const temporaryOutput = path.join(working, `export.${extension}`);
    const outputPath = path.join(storage, fileName);
    let totalFrames = 0;

    if (Object.hasOwn(SOURCE_EXTENSIONS, format)) {
      onProgress?.({ stage: "Validating source composition...", frame: 0, totalFrames: 0, percent: 4, etaSeconds: null });
      const page = await openIsolatedPage();
      const source = await buildSourceExport(page, { format, html, css, width, height });
      await fs.writeFile(temporaryOutput, source, { encoding: "utf8", signal: job });
    } else {
      const ffmpeg = encoderBinary();
      let audioPath;
      if (cleanVoiceover) {
        onProgress?.({ stage: "Generating offline voiceover...", frame: 0, totalFrames: 0, percent: 2, etaSeconds: null });
        audioPath = path.join(working, "voiceover.mp3");
        await generateVoiceoverFile(cleanVoiceover, voice, audioPath, ffmpeg, job);
      }
      if (cues.length) {
        const effectsPath = path.join(working, "effects.wav");
        await fs.writeFile(effectsPath, encodeWav(synthesizeTrack(cues, safeDuration)));
        if (audioPath) {
          const mixedPath = path.join(working, "mixed.wav");
          await execute(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-i", audioPath, "-i", effectsPath,
            "-filter_complex", "[0:a][1:a]amix=inputs=2:duration=longest:normalize=1", mixedPath],
            { signal: job, timeout: 15_000, maxBuffer: 100_000 });
          audioPath = mixedPath;
        } else audioPath = effectsPath;
      }
      const frameTimes = scheduleFrames(safeDuration, safeFps, await loadTimelineKernel());
      totalFrames = frameTimes.length;
      onProgress?.({ stage: "Launching deterministic renderer...", frame: 0, totalFrames, percent: 4, etaSeconds: null });
      job.throwIfAborted();
      const page = await openIsolatedPage();
      // High-frequency grain generates large, flickering per-frame GIF palettes.
      const rasterCss = format === "gif" ? css + "\n[data-mw-grain]::before { display:none }" : css;
      await page.setContent(buildExportDocument(html, rasterCss), { waitUntil: "load", timeout: 15_000 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.__motionWebAnimations = new Set();
      });
      const captureFrame = await createFrameCapture(page, { transparent: format === "png-sequence", signal: job });
      if (format === "png-sequence") zip = await openFrameZip(temporaryOutput);
      else encoder = startEncoder(ffmpeg, format, safeFps, totalFrames / safeFps, temporaryOutput, audioPath);

      // Bound output events; report mode also bounds geometry observations.
      const samples = new Set(geometryCheck === "off" ? [] :
        Array.from({ length: 9 }, (_, index) => Math.round(index * (totalFrames - 1) / 8)));
      let checkedFrames = 0;
      let sawDeclaredGeometry = false;
      const start = Date.now();
      const step = Math.max(1, Math.floor(totalFrames / 60));
      for (let frame = 0; frame < totalFrames; frame++) {
        job.throwIfAborted();
        const timeMs = frameTimes[frame];
        await page.evaluate((ms) => {
          for (const animation of document.getAnimations({ subtree: true })) {
            window.__motionWebAnimations.add(animation);
          }
          for (const animation of window.__motionWebAnimations) {
            animation.pause();
            animation.currentTime = ms;
          }
          void document.body.offsetHeight;
        }, timeMs);
        if (geometryCheck === "strict" || samples.has(frame)) {
          const report = await page.evaluate(measureMotionGeometry, { timeMs });
          checkedFrames += 1;
          sawDeclaredGeometry ||= report.layerCount > 0;
          const noDeclaredGeometry = geometryCheck === "strict" && frame === totalFrames - 1 && !sawDeclaredGeometry;
          const failed = geometryCheck === "strict" && (report.issues.length || report.truncated || noDeclaredGeometry);
          if (failed || samples.has(frame)) onGeometry?.({ ...report, frame, checkedFrames, totalFrames });
          if (noDeclaredGeometry) {
            throw new Error("No visible declared layers were checked. Mark meaningful layers with data-motion-safe or disable strict checks.");
          }
          if (failed) {
            throw new Error(`Geometry check failed at frame ${frame + 1}/${totalFrames} (${report.timeMs} ms). Review the reported geometry issues or disable strict checks.`);
          }
        }
        const png = await captureFrame();
        if (zip) await zip.frame(frame, png);
        else await encoder.write(png);
        const done = frame + 1;
        if (frame % step === 0 || done === totalFrames) {
          onProgress?.({
            stage: `Rendering frame ${done} / ${totalFrames}`,
            frame: done,
            totalFrames,
            percent: Math.round(5 + (done / totalFrames) * 90),
            etaSeconds: done < 5 ? null : Math.ceil(((Date.now() - start) / 1000 / done) * (totalFrames - done)),
          });
        }
      }

      onProgress?.({ stage: `Finalizing ${format.toUpperCase()}...`, frame: totalFrames, totalFrames, percent: 98, etaSeconds: null });
      if (zip) {
        await zip.finish();
        await zip.close();
        zip = undefined;
      } else {
        await encoder.finish();
      }
    }

    job.throwIfAborted();
    if (!(await fs.stat(temporaryOutput)).size) throw new Error("Export did not produce any output.");
    await fs.rename(temporaryOutput, outputPath);
    onProgress?.({ stage: "Saved to storage!", frame: totalFrames, totalFrames, percent: 100, etaSeconds: 0 });
    return { outputPath, fileName, duration: totalFrames ? totalFrames / safeFps : safeDuration, format };
  } catch (error) {
    job.throwIfAborted();
    throw error;
  } finally {
    clearTimeout(wallClock);
    signal?.removeEventListener("abort", abort);
    job.removeEventListener("abort", stop);
    try {
      const pending = [browser?.close(), encoder?.close(), zip?.close()];
      await Promise.allSettled(pending);
      if (working) await fs.rm(working, { recursive: true, force: true });
    } finally {
      isExportRunning = false;
    }
  }
}
