# MotionWeb Studio

A key-free motion graphics workbench for short HTML/CSS animations. Start from a template, edit the source beside a live preview, or turn a local reference video into an editable draft. Export the result as MP4, WebM, GIF, a transparent PNG sequence, or standalone HTML.

![MotionWeb's original editor displaying its built-in Precision in Motion template](docs/motionweb-ui.webp)

The image shows the original template workbench. The current editor adds split source panes, local reference analysis, scene cues, optional provider controls, and a format/resolution toolbar.

## Run locally

Requires Node.js 24, npm, and Chromium for rendered media. The app binds to loopback. It does not need an AI model or API key for templates, manual editing, reference analysis, or exports.

```sh
git clone https://github.com/rriyansh/MotionWeb.git
cd MotionWeb
npm ci
npm run setup:browser
npm run dev
```

Open `http://127.0.0.1:3000`. Playwright downloads Chromium during setup. The npm package installs its FFmpeg binary; if it is unavailable on your platform, install FFmpeg on your PATH. For editor-only startup you can install with `npm ci --ignore-scripts`; export still needs a suitable browser and encoder.

## Create your first clip

1. Choose a built-in template in **Settings → Projects**, or enter a brief into a configured optional AI provider.
2. Use **HTML** or **CSS** to open the source beside the live preview. Edit text, colors, layout, transforms, or keyframes. **Save draft** creates a project snapshot; **Undo** and **Redo** restore source, duration, and aspect ratio.
3. Set the duration and FPS. Scrub the timeline to see how motion lands. Start with 1–2 seconds at 720p to check local rendering prerequisites.
4. Choose format and resolution, then **Export**. Larger renders take longer. Narration is optional, MP4-only, and uses Python's `edge-tts` package and its network service.

### Analyze a reference video without uploading it

Open **Analyze reference video** and choose an MP4, WebM, or MOV file. Decoding uses the browser's installed codec support; a MOV container or uncommon codec may need conversion to H.264 MP4 or VP8/VP9 WebM. The analyzer samples up to 48 frames from the first 30 seconds, within its 100 MiB and 180-second input limits. It estimates cuts, palette, motion intensity and approximate position from small frame samples.

Click **Use as draft** to save editable graphic elements, CSS keyframes, and clickable scene cues. It does not extract original graphics, camera paths or easing curves, and the source video does not leave the browser. The optional chat **Image** attachment is a separate feature and asks for consent before sending an image to a configured cloud API.

### Optional AI

- **Ollama:** install and download a model yourself, then open **Settings → AI Models** to check model availability. Both discovery and generation use the configured local Ollama address.
- **Gemma:** the experimental **Generate with Gemma on this device** panel uses WebGPU; first use downloads over 300 MiB of model assets. Only the typed brief is used. Generated structured design choices are validated before becoming editable source.
- **NVIDIA NIM:** requires a key you obtain from NVIDIA. The app does not register accounts or fetch keys for you. The available models and free-tier limits depend on your account.

See [optional AI setup and privacy boundaries](docs/local-ai.md).

## Export behavior

| Format | Output | Notes |
| --- | --- | --- |
| MP4 | H.264 video | Optional narration; flattened background |
| WebM | VP9 video | Video only |
| GIF | Animated GIF | Up to 60 FPS; large files take longer |
| PNG sequence | ZIP of numbered PNG frames | Transparency where the composition leaves pixels empty |
| Standalone HTML | Single document with embedded CSS | Runs without an AI service or Node.js; executable project scripts and remote assets are blocked |

Resolution refers to the short side: 720p, 1080p, or 2160p (4K), at 16:9, 9:16, or 1:1. 30 FPS and 60 FPS are available. Renders sample a fixed animation timeline in Chromium; the displayed viewport is not recorded in real time. Inputs are bounded to 1–30 seconds. A local Chrome/FFmpeg build, codec availability, memory, and rendering complexity affect speed and output capacity. React and SVG are not separate export targets.

## Architecture

```mermaid
flowchart LR
  A["Template, text brief, or local video"] --> B["Browser source editor and preview"]
  A --> L["Local frame sampling"]
  L --> B
  B --> C["Local project snapshots"]
  B --> D["Fixed-time Chromium capture"]
  D --> E["FFmpeg video / GIF or PNG ZIP"]
  B --> F["Single-file HTML"]
```

The workbench uses [Express routes](server.mjs), [saved project snapshots](lib/projects.mjs), a [sandboxed browser editor](public/index.html), [local reference sampling](public/reference-analysis.mjs), and an [export renderer](lib/exporter.mjs). Keep it on loopback. It is not an authenticated multi-user service.

## Verification

```sh
npm test
MOTIONWEB_BROWSER_TEST=1 MOTIONWEB_STUDIO_TEST=1 MOTIONWEB_TEST_RENDER=1 npm test
```

The default suite runs fast local and server checks. The broader command additionally requires Chromium and FFmpeg. Browser Gemma tests use a deterministic test Worker to verify editor integration; they do not download or run actual weights on a GPU. Live NVIDIA requires a real user credential and is not part of tests. Use `MOTIONWEB_TEST_CHROMIUM` and `MOTIONWEB_CHROMIUM_EXECUTABLE` to point tests and renderer at an installed browser.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE).
