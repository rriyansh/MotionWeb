import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseFile } from "music-metadata";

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

async function getAudioDurationSeconds(filePath) {
  const metadata = await parseFile(filePath, { duration: true });
  const seconds = metadata.format.duration;
  if (typeof seconds !== "number" || Number.isNaN(seconds)) {
    throw new Error(`Could not read audio duration for ${filePath}`);
  }
  return seconds;
}

async function main() {
  if (fs.existsSync(audioDir) && !fs.statSync(audioDir).isDirectory()) {
    fs.unlinkSync(audioDir);
  }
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

    const durationSec = await getAudioDurationSeconds(outputFile);
    const totalSec = durationSec + (config.sceneBufferSeconds ?? 0.4);
    scene.durationInFrames = Math.ceil(totalSec * config.fps);
    // Remotion staticFile() expects forward slashes across macOS and Windows
    scene.audioFile = `audio/${fileName}`;

    console.log(
      `-> ${scene.id}: ${durationSec.toFixed(2)}s audio => ${scene.durationInFrames} frames`
    );
  }

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf-8");
  console.log("Updated studio/src/config.json with synced frame durations.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
