# MotionWeb Studio

<img src="docs/brand/project-icon.svg" width="88" height="88" alt="MotionWeb project icon">

[Release candidate: v1.0.1-rc.1](https://github.com/rriyansh/MotionWeb/releases/tag/v1.0.1-rc.1) · [Stable release v1.0.0](https://github.com/rriyansh/MotionWeb/releases/tag/v1.0.0) · [Changelog](CHANGELOG.md) · [Workbench CI](https://github.com/rriyansh/MotionWeb/actions/workflows/ci.yml) · [Render CI](https://github.com/rriyansh/MotionWeb/actions/workflows/render.yml)

Turn an HTML/CSS animation or a reference clip into an editable short, then render it frame by frame. **No account or API key is needed for templates, manual editing, reference analysis, or export.** Optional AI is local-first; hosted generation uses the key and limits of the provider you choose.

![Current MotionWeb Studio split preview and source editor showing a built-in animation](docs/motionweb-studio.webp)


[Studio Auto-Enhance](docs/studio-auto-enhance.md) helps you draft and review motion direction before sending it to a model. It is optional and runs locally.

## Try the MCP API Bridge demo

Open [`public/try.html`](public/try.html) from a clone or ZIP in your browser. No
server or install is needed. If MotionWeb is already running, use
[http://127.0.0.1:3000/try.html](http://127.0.0.1:3000/try.html). Change the end
card title, accent, and aspect ratio, then download the editable, standalone
HTML. All editing stays in the browser. This preview edits an authored scene; it
doesn't run a model, make an API call, or render video.

A 12-second editable scene with a real server-rack photo, staggered kinetic
type, an endpoint-to-tool morph, and a request/response sequence.
Both videos were exported from MotionWeb at 60 fps; strict layout validation
checked all 720 frames per export.

| Download | Format |
| --- | --- |
| [Landscape MP4](https://github.com/rriyansh/MotionWeb/releases/download/v1.0.1-rc.1/MCP-API-Bridge-16x9.mp4) | 1280 × 720 |
| [Portrait MP4](https://github.com/rriyansh/MotionWeb/releases/download/v1.0.1-rc.1/MCP-API-Bridge-9x16.mp4) | 720 × 1280 |
| [Editable scene](https://github.com/rriyansh/MotionWeb/releases/download/v1.0.1-rc.1/MCP-API-Bridge-Editable.zip) | Split HTML/CSS, embedded photo, standalone preview and editing instructions |

The demo is authored source, not a claim that every AI provider produces the
same output. To try the generation fixes before the stable release:

```sh
git clone --branch v1.0.1-rc.1 https://github.com/rriyansh/MotionWeb.git
cd MotionWeb
npm ci --ignore-scripts
npm run dev
```

## Technology stack

| Layer | Technology and role |
| --- | --- |
| Workbench | Browser-native HTML, CSS and JavaScript power the [split editor and preview](public/index.html). The timeline uses [TypeScript build commands](package.json). |
| Local server | [Node.js and Express](server.mjs) serve the workbench, project state and local API. |
| Rendering | [Playwright/Chromium and FFmpeg](lib/exporter.mjs) handle browser capture and media encoding respectively. See [export behavior](#export-behavior) for format-specific requirements. |
| Model generation | [Provider adapters](lib/providers.mjs) are optional; built-in scenes, manual edits and reference analysis do not require an API key. |

## Pick a starting point

| I want to… | Start here |
| --- | --- |
| Edit an animation without an AI account | [Run the editor](#quickstart-editor-without-an-api-key), then open **Settings → Projects**. |
| Build a scene from a short prompt, entirely offline | [Compose a studio scene](#compose-a-studio-scene). |
| Study a reference clip without uploading it | [Analyze a reference video](#analyze-a-reference-video-without-uploading-it). |
| Share an animation as video or source | [Check export requirements and formats](#export-behavior). |

## Compose a studio scene

Set the duration and aspect ratio first. Turn on **Studio Auto-Enhance**, enter one of these prompts and choose **Compose locally**. To skip the picker, start a message with `/studio`. The linked three-second MP4s use 30 fps.

| Prompt | Format | Example |
| --- | --- | --- |
| `SaaS dashboard "Cloud sync"` | Landscape | [Cloud sync](docs/examples/cloud-sync.mp4) |
| `Kinetic typography wave "Make it move"` | Portrait | [Make it move](docs/examples/make-it-move.mp4) |
| `Consumer brand "Solstice"` | Square | [Solstice](docs/examples/solstice.mp4) |

Use quotes for the visible title, up to 64 characters. The offline composer supports a sync demo, a type study and a brand deck. Change a control and compose again to compare versions. Undo restores the previous source. For a custom story, review the direction and choose **Send** with a configured model. See [motion controls and verification](docs/motion-kit.md).

See the [MotionWeb case study](https://iamreyansh.online/projects/motionweb) for a walkthrough of the editable scene and export pipeline. More tools by [Reyansh Dixit](https://github.com/rriyansh).

## Quickstart & Run Commands

<a id="quickstart-editor-without-an-api-key"></a>
<a id="run-locally"></a>

Requires Node.js 24 and npm. On a fresh workspace, edit **Starter title** and choose **Apply title** to make your first saved change. **Undo** restores the original. Use **HTML** or **CSS** for further edits; no provider setup is needed.

```sh
git clone https://github.com/rriyansh/MotionWeb.git
cd MotionWeb
npm ci --ignore-scripts
npm run dev
```

The single Node process serves the editor and local API together. No `.env` file is required for this quickstart. To customize it, copy `.env.example` to `.env` and set only the options you need: `MOTIONWEB_HOST`, `PORT`, `LOCAL_OLLAMA_URL`, or `LOCAL_DEFAULT_MODEL`. Keep the default loopback host for personal use.

For longer generated scenes, the cloud output budget is 16,384 tokens by default
(8,192 on Kilo Free), and Ollama requests 8,192. Set
`MOTIONWEB_CLOUD_OUTPUT_TOKENS` (2,048–32,768) or
`MOTIONWEB_LOCAL_OUTPUT_TOKENS` (2,048–16,384) in `.env` and restart.
Provider and model limits still apply. If generated scene code is truncated or
missing required motion, MotionWeb can make one repair or compact retry with the
same configured provider and model. If it still cannot validate the result, it
keeps the previous scene rather than saving partial code.

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The workbench binds to loopback; it is not a public hosting service. The preview works without Chromium setup. **All exports use a local Chromium browser through Playwright**, including source exports for validation. MotionWeb tries Playwright Chromium first, then Chrome or Edge and common system browser paths. To check what is available or explicitly install the Playwright browser:

On narrow screens, the workbench keeps export settings together and gives the timeline its own full-width touch area. Play/Pause and Replay stay together; focus the seek slider and use arrow keys for precise adjustments.

```sh
npm run setup:browser:check
npm run setup:browser
```

The check does not download anything. You can install the browser in a second terminal without stopping MotionWeb. MP4, WebM, and GIF also need FFmpeg on your PATH (on macOS with Homebrew: `brew install ffmpeg`). PNG sequence and source exports do not use FFmpeg. If you use `MOTIONWEB_CHROMIUM_EXECUTABLE`, install a compatible executable there or unset the override and restart MotionWeb.

## Create your first clip

1. Choose a built-in template in **Settings → Projects**, or enter a brief into a configured optional AI provider.
2. Use **HTML** or **CSS** to open the source beside the live preview. Edit text, colors, layout, transforms, or keyframes. **Save draft** creates a project snapshot; **Undo** and **Redo** restore source, duration, and aspect ratio.
3. Set the duration and FPS. Scrub the timeline to see how motion lands. Start with 1–2 seconds at the new-install default of 720p / 30 FPS for a quick draft. Choose 60 FPS when faster motion needs more detail. Existing saved preferences remain unchanged.
4. Choose format and resolution, then **Export**. Larger renders take longer. MP4 and WebM can include offline sound effects and optional offline narration.

If MotionWeb stops after saving a project file but before adding it to the Projects list, the next load restores that entry. The saved scene and your current project are left unchanged.
If a deletion is interrupted, the Projects list selects an available project instead of pointing at the deleted one.

### Which part of export failed?

| Last visible stage | What to check first |
| --- | --- |
| Browser preview renders, but source or PNG export fails | Run `npm run setup:browser:check` in the same checkout. The editor preview is not proof that the local Chromium capture process can start. |
| PNG export works, but MP4 or WebM fails | Keep the same short scene and export without narration. This separates frame capture from encoding and optional voice generation. Use the [export troubleshooting](#export-troubleshooting) checks rather than changing the scene first. |
| Export finishes, but pacing differs from the editor | Note the selected aspect ratio, duration and FPS with the result. Compare the same timeline position rather than comparing playback at different speeds. |

Start with a built-in template so a private source file or a provider response isn't needed to reproduce the issue.

### Analyze a reference video without uploading it

Open **Analyze reference video** and choose an MP4, WebM, or MOV file. Decoding uses the browser's installed codec support; a MOV container or uncommon codec may need conversion to H.264 MP4 or VP8/VP9 WebM. The analyzer samples up to 48 frames from the first 30 seconds, within its 100 MiB and 180-second input limits. It estimates cuts, palette, motion intensity and approximate position from small frame samples.

Click **Use as draft** to save editable graphic elements, CSS keyframes, and clickable scene cues. It does not extract original graphics, camera paths or easing curves, and the source video does not leave the browser. The optional chat **Image** attachment is a separate feature and asks for consent before sending an image to a configured cloud API.

### Choose an AI path in Settings → AI Models

The editor can open the saved scene without downloading the Settings panel. The first
click loads the panel locally; closing and reopening it reuses it. Loading
Settings does not contact a hosted provider.

| Path | What you need | What MotionWeb sends |
| --- | --- | --- |
| Templates and reference analysis | A browser. No model, account, or key. | Reference video stays in the browser; only the editable draft is saved by the local workbench. |
| Ollama | A running Ollama process and a downloaded model. | Text and project context to your configured Ollama address; no hosted key. |
| Browser Gemma | A supported WebGPU adapter and a first-use download over 300 MiB. | Only the typed brief to an in-browser model worker. |
| Kilo Free (hosted) | No API key. An eligible free model and capacity under the anonymous rate limit. | Typed prompts and relevant project text go to Kilo Gateway after consent. No reference images are sent. |
| Other hosted providers | Your own key for OpenRouter, Groq, Google AI Studio, Hugging Face Inference Providers, NVIDIA NIM, or another configured endpoint. | A request to the selected provider only when you ask to load its catalog, test the active model, or generate. |

To try **Kilo Free**, choose it under **Hosted provider**, fetch the current catalog, select an eligible `:free` model, and acknowledge the hosted data notice. Text still leaves your machine. Anonymous usage is rate-limited, not unlimited.

OpenRouter defaults to `:free` IDs, and does not silently select a paid fallback. That does not guarantee availability, speed, or an unlimited quota. Other hosted providers have account-, model-, region-, and plan-specific limits. MotionWeb never issues provider keys or signs up on your behalf. Catalog discovery is not an inference test; **Test active model** checks the selected model using your account allowance.

See [optional AI setup and privacy boundaries](docs/local-ai.md).

## Offline audio

Open **Audio** to preview a script with an installed offline browser voice or to generate an English rendered voice. Rendered audio starts at the beginning and is trimmed to the clip duration. Browser voices are preview-only; their availability depends on your operating system and browser. Rendered narration is processed offline by FFmpeg's `flite` filter (four English voices), and is included in MP4 and WebM. Check `ffmpeg -filters` for `flite` or launch with `MOTIONWEB_FFMPEG=/path/to/ffmpeg npm run dev` to select a compatible FFmpeg build. Without this filter, leave the script empty for effects-only exports.

Seek to a keyframe or scene to add a beat, click, or whoosh. Cue time and volume are editable; add a 120 BPM beat with one click. Toggle **Hear timeline effects** to play them with the timeline, or download a standalone PCM WAV. Cue edits are retained for that project in the current browser. MP4 and WebM carry the procedural track; GIF, PNG sequence, HTML, React, and SVG do not. No audio service key or network call is used for either effects or rendered narration.

### Back up and recover local projects

Before moving the checkout or troubleshooting a damaged scene, stop the local server and copy the entire `projects/` directory to a separate location. The per-project JSON files hold editable scenes and version history; `index.json` only records which projects are listed and selected. A rendered video is not a backup of an editable scene.

The project picker only lists readable scenes. If the selected scene is damaged, the picker selects a usable scene when one is available. It does not delete or repair the damaged file; keep that file if you plan to recover it from a backup. The next startup can reconstruct a missing index from intact scene files.

### Editing in multiple tabs

When the active project changes or another tab updates the project, MotionWeb
rejects stale manual edits instead of writing them over the other tab's work.
The rejected draft stays in the editor. Copy it before reopening the project,
then apply the parts you want to keep.

## Export behavior

MotionWeb runs one export at a time per local server. If another tab is exporting,
wait for it to finish or cancel it in that tab before retrying. Closing the
exporting tab cancels its export when the connection closes; wait for cleanup
before starting another render.

| Format | Output | Notes |
| --- | --- | --- |
| MP4 | H.264 video | Optional narration and effects (AAC); flattened background |
| WebM | VP9 video | Optional narration and effects (Opus) |
| GIF | Animated GIF | Up to 60 FPS; omitted FPS uses your saved preference capped at 60 |
| PNG sequence | ZIP of numbered PNG frames | Transparency where the composition leaves pixels empty |
| Standalone HTML | Single document with embedded CSS | Runs without an AI service or Node.js; active content is removed |
| React component | JavaScript module | A sandboxed iframe wrapper for the exported composition; React is required in the destination app |
| Inline SVG | SVG document | Requires one inline SVG root with no separate CSS; does not convert arbitrary HTML into SVG |

Resolution refers to the short side: 720p, 1080p, or 2160p (4K), at 16:9, 9:16, or 1:1. 30 FPS and 60 FPS are available. Renders sample a fixed animation timeline in Chromium; the displayed viewport is not recorded in real time. Inputs are bounded to 1–30 seconds. A local Chrome/FFmpeg build, codec availability, memory, and rendering complexity affect speed and output capacity.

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

## Export troubleshooting

| Symptom | What to check |
| --- | --- |
| Playwright says its Chromium executable is missing | Run `npm run setup:browser` from this checkout. If `MOTIONWEB_CHROMIUM_EXECUTABLE` is set, confirm it points to a compatible browser or unset it and restart. |
| MP4, WebM, or GIF fails before encoding | Run `ffmpeg -version` in the same shell as MotionWeb. Install FFmpeg on PATH or point `MOTIONWEB_FFMPEG` at its executable and restart the server. PNG ZIP and source formats use Chromium but do not require FFmpeg. |
| Video renders but offline narration is unavailable | Run `ffmpeg -filters` and check for `flite`. Use a build with the filter for narration, or export with the script empty to keep procedural effects only. |
| Browser preview works but the reference cannot be decoded | Re-encode the reference as H.264 MP4 or VP8/VP9 WebM. A supported file extension does not guarantee the browser can read its codec. |

## Verification

Fast local and server checks:

```sh
npm ci --ignore-scripts
npm test
```

To reproduce the render workflow on a POSIX shell, install FFmpeg (including `ffprobe` and the `flite` filter) and `unzip` on PATH, then run:

```sh
npm run setup:browser
react_fixture="$(mktemp -d)"
npm install --prefix "$react_fixture" --ignore-scripts --no-audit --no-fund react@18.3.1 react-dom@18.3.1
MOTIONWEB_BROWSER_TEST=1 MOTIONWEB_STUDIO_TEST=1 MOTIONWEB_SOURCE_TEST=1 \
MOTIONWEB_TEST_RENDER=1 MOTIONWEB_AUDIO_TEST=1 MOTIONWEB_REACT_TEST_ROOT="$react_fixture" npm test
```

The React install is a test fixture, not a workbench dependency. Browser Gemma and hosted provider UI tests use deterministic fixtures to verify transport, credential isolation, safe errors, and local fallback. They are not evidence of live GPU inference or a provider's current quota. Use a genuine provider credential only in the local settings panel to test that provider. Use `MOTIONWEB_TEST_CHROMIUM` and `MOTIONWEB_CHROMIUM_EXECUTABLE` to point tests and renderer at an installed browser.

The frame-step module loads when you open **Layout check & frame steps**, not when the project first opens. The editor still waits for the real project and geometry support before drawing its first preview.

### Compare cold startup

With Chromium installed, run the production server benchmark against a checkout of
the baseline revision:

```sh
node scripts/bench-workbench-startup.mjs /path/to/baseline 5
```

It alternates baseline and candidate with fresh Chromium contexts, disabled caches,
and 400 ms latency / 400 kbps. Both workbenches use temporary local data and are
measured with the starter and a larger saved scene. Each JSON line reports time to
an editable title and the first sandbox preview tick, plus transfer sizes for key
resources. This is a controlled comparison, not a device frame-rate measurement.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE).

### Running the studio beyond localhost

MotionWeb is a single-user editor with shared local projects and settings, not a multi-tenant hosted service. Keep the default loopback bind for personal use. The editor serves its API on the same origin without enabling cross-origin access. It blocks unrecognized hosts and cross-origin browser API requests, and prevents other sites from embedding the editor.

If you intentionally run it behind a reverse proxy, keep the Node process on loopback or a private service network, set `MOTIONWEB_PUBLIC_ORIGIN=https://studio.example` to your exact external HTTPS origin, preserve the public `Host` header, and enforce authentication at the proxy for **all** paths. Do not publish the Node port. These browser boundaries are not user authentication or a substitute for HTTPS and access control.

### Timeline internals

The preview's frame stepper and the export clock share a TypeScript module in
`src/timeline.mts`. The render server can generate its frame timestamps in one
call to a small, first-party Rust/WASM kernel. If the module cannot load, the
TypeScript fallback uses the same timestamps. The preview gives CSS animations
the full display refresh rate while sending fewer timeline HUD updates.

The generated JS and WASM are checked in, so running MotionWeb doesn't require
Rust or a separate TypeScript build. To rebuild after editing the sources:

```sh
npm ci --ignore-scripts
npm run build:timeline
rustup target add wasm32-unknown-unknown
npm run build:timeline-wasm
node --test tests/timeline.test.mjs
```

The kernel only prepares timestamps; Chromium still renders the frames, and
FFmpeg still encodes them. This is not a claim of faster MP4 exports or a fixed
frame rate on all devices.
