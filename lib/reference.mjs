import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

function probeVideoDuration(videoPath) {
  const res = spawnSync(ffmpegPath, ["-i", videoPath], { encoding: "utf-8" });
  const match = (res.stderr || "").match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 3;
  return Math.max(0.5, Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]));
}

export function extractReferenceFrames(reference) {
  if (!reference || typeof reference.dataUrl !== "string") {
    return [];
  }

  const match = reference.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Invalid reference file encoding.");
  }

  const mimeType = match[1].toLowerCase();
  const base64Data = match[2];

  if (mimeType.startsWith("image/")) {
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    const safeMime = allowed.includes(mimeType) ? mimeType : "image/jpeg";
    return [{ mimeType: safeMime, base64: base64Data }];
  }

  if (mimeType.startsWith("video/")) {
    if (!ffmpegPath) {
      throw new Error("ffmpeg-static is required to extract keyframes from reference videos.");
    }

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "mw-ref-"));
    const ext = mimeType.includes("webm") ? "webm" : "mp4";
    const tempVideo = path.join(workDir, `ref.${ext}`);

    try {
      fs.writeFileSync(tempVideo, Buffer.from(base64Data, "base64"));
      const duration = probeVideoDuration(tempVideo);
      const timestamps =
        duration < 1.2
          ? [0]
          : [duration * 0.14, duration * 0.5, duration * 0.84];

      const frames = [];
      for (let i = 0; i < timestamps.length; i++) {
        const outFrame = path.join(workDir, `frame_${i}.jpg`);
        const run = spawnSync(
          ffmpegPath,
          [
            "-y",
            "-ss",
            timestamps[i].toFixed(2),
            "-i",
            tempVideo,
            "-frames:v",
            "1",
            "-vf",
            "scale=min(768\\,iw):-2",
            "-q:v",
            "4",
            outFrame,
          ],
          { stdio: "ignore" }
        );
        if (run.status === 0 && fs.existsSync(outFrame)) {
          frames.push({
            mimeType: "image/jpeg",
            base64: fs.readFileSync(outFrame).toString("base64"),
          });
        }
      }

      if (frames.length === 0) {
        throw new Error("Could not extract keyframes from the uploaded reference video.");
      }
      return frames;
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }

  throw new Error("Unsupported reference format. Upload a PNG, JPG, WebP, MP4, or WebM file.");
}
