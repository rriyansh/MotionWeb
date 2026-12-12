# MotionWeb export formats

MotionWeb captures CSS animation at explicit frame times in Chromium. It does not require a model, account, or API key to render. Export runs on the local Node.js workbench, not in a browser-only static deployment.

| Format | Download | Contents |
| --- | --- | --- |
| MP4 | `.mp4` | H.264, 4:2:0; optional narration |
| WebM | `.webm` | VP9, 4:2:0; no narration or alpha |
| GIF | `.gif` | Looping palette animation, at most 60 sampled frames a second |
| PNG sequence | `.zip` | Ordered `frame-000000.png` files, with the composition's transparent background and alpha retained |
| HTML/CSS | `.html` | Standalone HTML with inline CSS, no JavaScript or external assets |

GIF frame delays use whole centiseconds. A 30 or 60 fps source can have alternating frame delays in the output; GIF is not a precision timing interchange format. Prefer MP4, WebM, or PNG sequences when exact frame sampling is important. HTML export retains editable source; it does not convert arbitrary HTML to vector SVG or a React component.

| Size | Landscape | Portrait | Square |
| --- | --- | --- | --- |
| 720p | 1280×720 | 720×1280 | 720×720 |
| 1080p | 1920×1080 | 1080×1920 | 1080×1080 |
| 4K UHD | 3840×2160 | 2160×3840 | 2160×2160 |

Start with one second at 720p and 30 fps. The API accepts 1–30 seconds and integer rates of 15–120 (15–60 for GIF). Export work scales with resolution, duration and rate; a long 4K clip can take multiple minutes. Only one job runs at a time. Cancelling/disconnecting removes staged output. PNG ZIPs are bounded to 1 GiB and every job has a 15-minute limit.

## Reproduce the browser-backed tests

Use Node.js 24 (the CI version). For Linux tests, install FFmpeg, FFprobe, and unzip through your system package manager. MotionWeb uses a present bundled FFmpeg or falls back to `ffmpeg` on PATH; that FFmpeg needs H.264 and VP9 encoders. The renderer installs Chromium via Playwright.

```sh
npm ci --ignore-scripts
npx --no-install playwright install chromium --only-shell
MOTIONWEB_TEST_RENDER=1 node --test tests/export.test.mjs
```

The fixture opens the same export HTTP route as the editor and downloads actual artifacts. It checks H.264 720p/30 and 4K UHD/60, VP9 1080p/60, GIF 720p/30, and a 720p/30 transparent PNG archive, verifies HTML download and invalid options, and interrupts a render to check staging cleanup. These are representative clips, not a test of every format/resolution/device combination.

## Local HTTP API

`POST /api/export/stream` accepts HTML/CSS source (or defaults to the active project), `format` (`mp4`, `webm`, `gif`, `png-sequence`, `html`), `resolution` (`720p`, `1080p`, `4k`), `aspectRatio` (`16:9`, `9:16`, `1:1`), `duration`, and `fps`. The SSE stream reports progress and ends with either a `done` event (including `downloadUrl`) or an `error`.

Render with trusted local compositions. The renderer intentionally disables scripts and remote browser requests; use inline CSS, system fonts, or embedded data images/fonts. Rendering does not capture JavaScript-driven canvas, remote media, or live streaming resources. Optional narration is a separate network-backed `edge-tts` step and only available for MP4. Keep the unauthenticated workbench on loopback.
