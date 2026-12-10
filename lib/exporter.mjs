import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { chromium } from "playwright";

export function getDimensions(aspectRatio) {
  switch (aspectRatio) {
    case "9:16":
      return { width: 720, height: 1280 };
    case "1:1":
      return { width: 1080, height: 1080 };
    case "16:9":
    default:
      return { width: 1280, height: 720 };
  }
}

function buildDocument(html, css) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 100vw; height: 100vh; overflow: hidden; }
${css}
</style>
</head>
<body>${html}</body>
</html>`;
}

export async function exportVideo({ html, css, aspectRatio = "16:9", duration = 5, fps = 30 }) {
  if (!ffmpegPath) {
    throw new Error("ffmpeg-static binary not available for this platform.");
  }

  const safeDuration = Math.min(30, Math.max(1, Number(duration) || 5));
  const safeFps = Math.min(60, Math.max(15, Number(fps) || 30));
  const { width, height } = getDimensions(aspectRatio);
  const totalFrames = Math.ceil(safeDuration * safeFps);
  const outputPath = path.join(os.tmpdir(), `motionweb-${Date.now()}.mp4`);

  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });

    await page.setContent(buildDocument(html, css), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);

    // Hold references to all CSS animations at t=0 so completed ones stay scrubbable
    await page.evaluate(() => {
      const anims = document.getAnimations({ subtree: true });
      window.__MW_ANIMS = new Set(anims);
      for (const anim of window.__MW_ANIMS) {
        anim.pause();
        anim.currentTime = 0;
      }
    });

    const ffmpeg = spawn(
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
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-preset",
        "fast",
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
        else reject(new Error(`FFmpeg exited with code ${code}: ${stderrLog.slice(-400)}`));
      });
    });

    for (let frame = 0; frame < totalFrames; frame++) {
      const timeMs = (frame / safeFps) * 1000;

      await page.evaluate(async (ms) => {
        for (const anim of document.getAnimations({ subtree: true })) {
          window.__MW_ANIMS.add(anim);
        }
        for (const anim of window.__MW_ANIMS) {
          anim.pause();
          anim.currentTime = ms;
        }
        await new Promise((r) => requestAnimationFrame(r));
      }, timeMs);

      const frameBuffer = await page.screenshot({ type: "jpeg", quality: 92 });
      if (!ffmpeg.stdin.write(frameBuffer)) {
        await once(ffmpeg.stdin, "drain");
      }
    }

    ffmpeg.stdin.end();
    await ffmpegDone;

    if (!fs.existsSync(outputPath)) {
      throw new Error("MP4 output file was not created.");
    }

    return outputPath;
  } finally {
    await browser.close();
  }
}
