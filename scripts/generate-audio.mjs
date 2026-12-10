import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(rootDir, "studio", "src", "config.json");
const audioDir = path.join(rootDir, "studio", "public", "audio");

function resolvePythonBin() {
  const candidates = process.platform === "win32" ? ["python", "py"] : ["python3", "python"];
  for (const bin of candidates) {
    const check = spawnSync(bin, ["--version"], { stdio: "ignore" });
    if (check.status === 0) {
      return bin;
    }
  }
  throw new Error("Python not found in PATH.");
}

function getAudioDurationSeconds(filePath) {
  const result = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf-8" }
  );

  if (result.status !== 0) {
    throw new Error(`ffprobe failed: ${result.stderr || "Ensure FFmpeg is installed."}`);
  }

  const seconds = parseFloat(result.stdout.trim());
  if (Number.isNaN(seconds)) {
    throw new Error(`Invalid duration parsed for ${filePath}`);
  }
  return seconds;
}

function main() {
  fs.mkdirSync(audioDir, { recursive: true });
  const pythonBin = resolvePythonBin();
  const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));

  for (const scene of config.scenes) {
    if (!scene.voiceover || !scene.voiceover.trim()) {
      scene.audioFile = "";
      continue;
    }

    const fileName = `${scene.id}.mp3`;
    const outputFile = path.join(audioDir, fileName);

    console.log(`Generating voiceover for ${scene.id}...`);
    const ttsResult = spawnSync(
      pythonBin,
      [
        "-m",
        "edge_tts",
        "--voice",
        config.voice,
        "--text",
        scene.voiceover,
        "--write-media",
        outputFile,
      ],
      { encoding: "utf-8" }
    );

    if (ttsResult.status !== 0) {
      throw new Error(
        `edge-tts failed for ${scene.id}. Run "pip install edge-tts".\n${ttsResult.stderr}`
      );
    }

    const durationSec = getAudioDurationSeconds(outputFile);
    const totalSec = durationSec + (config.sceneBufferSeconds ?? 0.4);
    scene.durationInFrames = Math.ceil(totalSec * config.fps);
    // Remotion staticFile() always expects forward slashes on both macOS and Windows
    scene.audioFile = `audio/${fileName}`;

    console.log(
      `-> ${scene.id}: ${durationSec.toFixed(2)}s audio => ${scene.durationInFrames} frames`
    );
  }

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf-8");
  console.log("Updated studio/src/config.json with synced frame durations.");
}

main();
