import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const entryPoint = path.join(rootDir, "studio", "src", "index.ts");
const publicDir = path.join(rootDir, "studio", "public");
const outputDir = path.join(rootDir, "out");
const outputLocation = path.join(outputDir, "video.mp4");

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });

  console.log("Bundling Remotion project...");
  const serveUrl = await bundle({
    entryPoint,
    publicDir,
  });

  const composition = await selectComposition({
    serveUrl,
    id: "MotionWebVideo",
  });

  console.log(
    `Rendering ${composition.width}x${composition.height} @ ${composition.fps}fps (${composition.durationInFrames} frames)...`
  );

  let lastPercent = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation,
    // Keep concurrency at 2 for 16GB Intel Mac stability
    concurrency: 2,
    onProgress: ({ progress }) => {
      const percent = Math.floor(progress * 100);
      if (percent !== lastPercent && percent % 10 === 0) {
        lastPercent = percent;
        console.log(`Render progress: ${percent}%`);
      }
    },
  });

  console.log(`Video exported successfully: ${outputLocation}`);
}

main().catch((err) => {
  console.error("Export failed:", err);
  process.exit(1);
});
