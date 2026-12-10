import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { chromium } from "playwright";
import { ensureStorageDir } from "./settings.mjs";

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

function buildDocument(html, css) {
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

export async function exportVideo({
  html,
  css,
  aspectRatio = "16:9",
  duration = 12,
  fps = 120,
  resolution = "720p",
  onProgress,
  signal,
}) {
  if (!ffmpegPath) {
    throw new Error("ffmpeg-static binary not available for this platform.");
  }

  const safeDuration = Math.min(30, Math.max(1, Number(duration) || 12));
  const safeFps = Math.min(120, Math.max(15, Number(fps) || 120));
  const { width, height } = getDimensions(aspectRatio, resolution);
  const totalFrames = Math.ceil(safeDuration * safeFps);

  const storageDir = ensureStorageDir();
  const fileName = makeTimestampName();
  const outputPath = path.join(storageDir, fileName);

  onProgress?.({ stage: "Launching renderer...", frame: 0, totalFrames, percent: 0 });
  const browser = await chromium.launch({ headless: true });
  let ffmpeg = null;

  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });

    await page.setContent(buildDocument(html, css), { waitUntil: "domcontentloaded" });
    // Bounded font wait so offline or slow font CDNs never hang video export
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

    ffmpeg = spawn(
      ffmpegPath,
      [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-framerate",
        String(safeFps),
        "-i",
        "pipe:0",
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
        "18",
        outputPath,
      ],
      { stdio: ["pipe", "ignore", "pipe"] }
    );

    let stderrLog = "";
    ffmpeg.stderr.on("data", (chunk) => {
      stderrLog += chunk.toString();
    });

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpeg.on("error", reject);
      ffmpeg.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited (${code}): ${stderrLog.slice(-360)}`));
      });
    });

    for (let frame = 0; frame < totalFrames; frame++) {
      if (signal?.aborted) {
        throw new Error("Export cancelled.");
      }

      const timeMs = (frame / safeFps) * 1000;

      // Synchronous layout flush avoids headless Chromium rAF throttling stalls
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

      if (frame % 4 === 0 || frame === totalFrames - 1) {
        const percent = Math.round(((frame + 1) / totalFrames) * 95);
        onProgress?.({
          stage: `Rendering frame ${frame + 1} / ${totalFrames}`,
          frame: frame + 1,
          totalFrames,
          percent,
        });
      }
    }

    onProgress?.({
      stage: "Finalizing MP4 encoding...",
      frame: totalFrames,
      totalFrames,
      percent: 98,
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
    });

    return { outputPath, fileName };
  } catch (err) {
    if (ffmpeg && !ffmpeg.killed) {
      ffmpeg.kill("SIGKILL");
    }
    if (fs.existsSync(outputPath)) {
      fs.unlinkSync(outputPath);
    }
    throw err;
  } finally {
    await browser.close();
  }
}
