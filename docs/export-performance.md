# Rendering performance

MotionWeb seeks CSS animations explicitly for each frame, then captures a lossless PNG from the Chromium compositor. Video encoders still use the same resolution, frame rate, quality, and frame order. MotionWeb asks Chromium for faster PNG encoding for its internal video frames; PNG sequences keep the usual lossless compression because they are stored directly in the ZIP. If the compositor capture is unavailable, the exporter falls back to the Playwright screenshot path. A frame timeout or cancellation fails the incomplete job rather than dropping frames.

## Measured on one local fixture

One-second H.264 MP4, 1280×720 at 60 frames per second, with animated gradients, translation, and a shadow. Timings include the entire local SSE export request and artifact download; they exclude FFprobe validation. Each trial starts a new renderer. Same Linux host, Node.js 24, Chromium 158.0.8127.0 and FFmpeg 7.1.6; this is not a general throughput guarantee.

| Capture path | Three runs, seconds | Median |
| --- | --- | --- |
| Previous Playwright screenshot wrapper | 19.011, 19.543, 19.959 | 19.543 s |
| Chromium compositor PNG | 5.654, 5.872, 4.789 | 5.654 s |

This fixture took about 71% less elapsed time. All six clips contained sixty H.264 frames at 1280×720, and the optimized file matched the baseline SHA-256 in each corresponding trial. A taller canvas, desktop load, browser build, or composition can change both timings and file bytes. The real export regression suite additionally checks a frame boundary by decoding PNG pixels, checks transparency, and verifies actual MP4, WebM, GIF and cancellation output.

## Reproduce

With Node.js 24, FFmpeg/FFprobe and the MotionWeb browser installed:

```sh
git worktree add --detach ../motionweb-baseline 8e3f5e3cc4e61e8f75a8ce94a6922c618702a643
(cd ../motionweb-baseline && npm ci --ignore-scripts)
npm ci --ignore-scripts
npm run setup:browser
node scripts/benchmark-export.mjs ../motionweb-baseline 3 720p
node scripts/benchmark-export.mjs . 3 720p
```

Provide `4k` instead of `720p` to measure one-second 3840×2160/30 clips, or omit the last argument to measure both. The benchmark isolates project data and removes its temporary outputs. For fast iteration on your own project, start with a short 720p/30 export and only increase resolution or frame rate for the final artifact.
