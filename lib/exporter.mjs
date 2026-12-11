import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { chromium } from "playwright";
import { ensureStorageDir } from "./settings.mjs";

export const VOICE_OPTIONS = [
  { id: "en-IN-PrabhatNeural", label: "Indian English (Male)" },
  { id: "en-IN-NeerjaNeural", label: "Indian English (Female)" },
  { id: "en-US-AndrewNeural", label: "US English (Male)" },
  { id: "en-US-AvaNeural", label: "US English (Female)" },
  { id: "hi-IN-MadhurNeural", label: "Hindi (Male)" },
  { id: "hi-IN-SwaraNeural", label: "Hindi (Female)" },
];

let isExportRunning = false;

export function getDimensions(aspectRatio, resolution = "720p") {
  const isFullHd = resolution === "1080p";
  switch (aspectRatio) {
    case "9:16":
      return isFullHd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
    case "1:1":
      return { width: 1080, height: 1080 };
    case "16:9":
    default:
      return isFullHd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
}

function buildExportDocument(html, css) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300..800;1,9..40,400&family=Google+Sans:wght@400;500;700&display=swap" rel="stylesheet" />
<style>
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 100vw; height: 100vh; overflow: hidden; }
${css}
</style>
</head>
<body>${html}</body>
</html>`;
}

function makeTimestampName() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `motion-web-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}.mp4`;
}

function resolvePythonBin() {
  const candidates = process.platform === "win32" ? ["python", "py"] : ["python3", "python"];
  for (const bin of candidates) {
    const check = spawnSync(bin, ["--version"], { stdio: "ignore" });
    if (check.status === 0) return bin;
  }
  return null;
}

function probeDurationWithFfmpeg(audioPath) {
  const res = spawnSync(ffmpegPath, ["-i", audioPath], { encoding: "utf-8" });
  const match = (res.stderr || "").match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function generateVoiceoverFile(text, voice = "en-IN-PrabhatNeural") {
  const cleanText = (text || "").trim();
  if (!cleanText) throw new Error("Voiceover script is empty.");

  const pythonBin = resolvePythonBin();
  if (!pythonBin) {
    throw new Error("Python 3 is required for free edge-tts voiceover generation.");
  }

  const safeVoice = VOICE_OPTIONS.some((v) => v.id === voice) ? voice : "en-IN-PrabhatNeural";
  const tempAudioPath = path.join(os.tmpdir(), `mw-vo-${Date.now()}-${Math.random().toString(16).slice(2)}.mp3`);

  const tts = spawnSync(
    pythonBin,
    ["-m", "edge_tts", "--voice", safeVoice, "--text", cleanText, "--write-media", tempAudioPath],
    { encoding: "utf-8" }
  );

  if (tts.status !== 0 || !fs.existsSync(tempAudioPath)) {
    throw new Error(
      `Voiceover failed. Run "pip3 install edge-tts". ${(tts.stderr || "").slice(0, 180)}`
    );
  }

  return {
    tempAudioPath,
    audioSeconds: ffmpegPath ? probeDurationWithFfmpeg(tempAudioPath) : null,
  };
}

export function synthesizeVoiceoverPreview({ text, voice = "en-IN-PrabhatNeural" }) {
  const { tempAudioPath, audioSeconds } = generateVoiceoverFile(text, voice);
  try {
    return {
      buffer: fs.readFileSync(tempAudioPath),
      durationSeconds: audioSeconds,
    };
  } finally {
    if (fs.existsSync(tempAudioPath)) fs.unlinkSync(tempAudioPath);
  }
}

export async function exportVideo({
  html,
  css,
  aspectRatio = "16:9",
  duration = 12,
  fps = 120,
  resolution = "720p",
  voiceover = "",
  voice = "en-IN-PrabhatNeural",
  onProgress,
  signal,
}) {
  if (isExportRunning) {
    throw new Error("An export is already in progress. Wait for it to finish or cancel it first.");
  }
  if (!ffmpegPath) {
    throw new Error("ffmpeg-static binary not available for this platform.");
  }

  isExportRunning = true;
  let tempAudioPath = null;
  let browser = null;
  let ffmpeg = null;
  let outputPath = "";

  try {
    let safeDuration = Math.min(30, Math.max(1, Number(duration) || 12));
    const safeFps = Math.min(120, Math.max(15, Number(fps) || 120));
    const { width, height } = getDimensions(aspectRatio, resolution);
    const cleanVoiceover = typeof voiceover === "string" ? voiceover.trim() : "";

    if (cleanVoiceover) {
      onProgress?.({
        stage: "Generating free neural voiceover...",
        frame: 0,
        totalFrames: 0,
        percent: 2,
        etaSeconds: null,
      });
      const audio = generateVoiceoverFile(cleanVoiceover, voice);
      tempAudioPath = audio.tempAudioPath;
      if (audio.audioSeconds && audio.audioSeconds + 0.35 > safeDuration) {
        safeDuration = Math.min(30, Math.ceil((audio.audioSeconds + 0.35) * 10) / 10);
      }
    }

    const totalFrames = Math.ceil(safeDuration * safeFps);
    const storageDir = ensureStorageDir();
    const fileName = makeTimestampName();
    outputPath = path.join(storageDir, fileName);

    onProgress?.({
      stage: "Launching deterministic renderer...",
      frame: 0,
      totalFrames,
      percent: 4,
      etaSeconds: null,
    });

    browser = await chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage", "--font-render-hinting=none"],
    });

    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });

    await page.setContent(buildExportDocument(html, css), { waitUntil: "domcontentloaded" });
    await Promise.race([
      page.evaluate(() => document.fonts.ready),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);

    await page.evaluate(() => {
      window.__MW_ANIMS = new Set(document.getAnimations({ subtree: true }));
      for (const anim of window.__MW_ANIMS) {
        anim.pause();
        anim.currentTime = 0;
      }
      void document.body.offsetHeight;
    });

    const ffmpegArgs = [
      "-y",
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "-framerate",
      String(safeFps),
      "-i",
      "pipe:0",
    ];

    if (tempAudioPath) {
      ffmpegArgs.push("-i", tempAudioPath, "-map", "0:v:0", "-map", "1:a:0");
    }

    ffmpegArgs.push(
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-preset",
      "veryfast",
      "-crf",
      "18"
    );

    if (tempAudioPath) {
      ffmpegArgs.push("-af", "apad", "-t", String(safeDuration), "-c:a", "aac", "-b:a", "192k");
    }

    ffmpegArgs.push(outputPath);

    ffmpeg = spawn(ffmpegPath, ffmpegArgs, { stdio: ["pipe", "ignore", "pipe"] });

    let stderrLog = "";
    ffmpeg.stderr.on("data", (chunk) => {
      stderrLog += chunk.toString();
    });

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpeg.on("error", reject);
      ffmpeg.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited (${code}): ${stderrLog.slice(-340)}`));
      });
    });

    const renderStart = Date.now();
    const progressStep = Math.max(1, Math.floor(totalFrames / 60));

    for (let frame = 0; frame < totalFrames; frame++) {
      if (signal?.aborted) {
        throw new Error("Export cancelled.");
      }

      const timeMs = (frame / safeFps) * 1000;

      // Synchronous layout flush prevents headless Chromium rAF throttling stalls
      await page.evaluate((ms) => {
        for (const anim of document.getAnimations({ subtree: true })) {
          window.__MW_ANIMS.add(anim);
        }
        for (const anim of window.__MW_ANIMS) {
          anim.pause();
          anim.currentTime = ms;
        }
        void document.body.offsetHeight;
      }, timeMs);

      const frameBuffer = await page.screenshot({ type: "jpeg", quality: 88 });
      if (!ffmpeg.stdin.write(frameBuffer)) {
        await once(ffmpeg.stdin, "drain");
      }

      if (frame % progressStep === 0 || frame === totalFrames - 1) {
        const doneFrames = frame + 1;
        const elapsedSec = (Date.now() - renderStart) / 1000;
        const etaSeconds =
          doneFrames > 4
            ? Math.max(1, Math.round((elapsedSec / doneFrames) * (totalFrames - doneFrames)))
            : null;
        const percent = Math.min(95, Math.max(5, Math.round((doneFrames / totalFrames) * 95)));

        onProgress?.({
          stage: `Rendering frame ${doneFrames} / ${totalFrames}`,
          frame: doneFrames,
          totalFrames,
          percent,
          etaSeconds,
        });
      }
    }

    onProgress?.({
      stage: tempAudioPath ? "Muxing voiceover & encoding MP4..." : "Finalizing MP4 encoding...",
      frame: totalFrames,
      totalFrames,
      percent: 98,
      etaSeconds: 1,
    });

    ffmpeg.stdin.end();
    await ffmpegDone;

    if (!fs.existsSync(outputPath)) {
      throw new Error("MP4 output file was not created.");
    }

    onProgress?.({
      stage: "Saved to storage!",
      frame: totalFrames,
      totalFrames,
      percent: 100,
      etaSeconds: 0,
    });

    return { outputPath, fileName, duration: safeDuration };
  } catch (err) {
    if (ffmpeg && !ffmpeg.killed) ffmpeg.kill("SIGKILL");
    if (outputPath && fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    throw err;
  } finally {
    if (tempAudioPath && fs.existsSync(tempAudioPath)) fs.unlinkSync(tempAudioPath);
    if (browser) await browser.close();
    isExportRunning = false;
  }
}
