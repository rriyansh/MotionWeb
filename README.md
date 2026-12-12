# MotionWeb: HTML/CSS Motion Graphics Editor and MP4 Exporter

MotionWeb is a browser-based editor for turning HTML and CSS animations into short MP4 videos. Start from a template or edit your own code, preview the animation, and export in landscape (16:9), portrait (9:16), or square (1:1).

## Editor preview

![MotionWeb's actual editor displaying the built-in Precision in Motion template](docs/motionweb-ui.webp)

Captured in local Chromium after the built-in template rendered, without an AI API key.

## Workflow preview

![MotionWeb architecture: editor, Express API, Chromium frame capture and FFmpeg export](docs/architecture.svg)

Open the [tested source beta](https://github.com/rriyansh/MotionWeb/releases/tag/v1.0.0-beta.1) for the verified H.264 export details and platform limitations. The diagram above is an architecture illustration, not a product screenshot.

```mermaid
flowchart LR
  A["Template or HTML/CSS"] --> B["Browser preview and saved project"]
  B --> C["Export settings"]
  C --> D["Playwright captures Chromium frames"]
  D --> E["FFmpeg encodes H.264 MP4"]
  E --> F["Local download"]
```

1. Open the editor and start from a template. Adjust the HTML or CSS and check the browser preview.
2. Set the aspect ratio and duration. Start with a one-second square export to smoke-test the installation.
3. Download the MP4 and check that it opens. Test your intended resolution and audio separately before a longer export.

**Source:** [editor](public/index.html) · [project persistence and revisions](lib/projects.mjs) · [export renderer](lib/exporter.mjs) · [Express routes](server.mjs)

## How it works

- The Node.js/Express app serves the editor and manages projects and revisions.
- Playwright renders animation frames in Chromium. FFmpeg encodes those frames as MP4. Exports are limited to 30 seconds.
- Manual editing and video export do not require an AI provider key. Optional AI editing supports local Ollama and cloud providers. Optional generated voiceover uses Python's `edge-tts`.

## Run locally

With Node.js 24 and Git:

```sh
git clone https://github.com/rriyansh/MotionWeb.git
cd MotionWeb
npm ci
npm run setup:browser
npm run dev
```

Open `http://127.0.0.1:3000`. The editor binds to loopback by default. If you deliberately change `MOTIONWEB_HOST` for a container or a trusted development environment, restrict access separately; the app does not authenticate clients. On a clean machine, Playwright downloads Chromium during setup; the npm install provides the FFmpeg dependency. The first Chromium setup needs a network connection. Cloud AI and optional voice synthesis are not required to edit or export. The optional settings are listed in [`.env.example`](.env.example).

## Before you share the editor

Run MotionWeb on a trusted machine and keep its port off the public internet. The server is intended as a personal workbench, not as an authenticated or multi-user service. Only render HTML and CSS you trust. Use the editor and export panel to test a short MP4 before relying on your browser and FFmpeg installation.

## License

MotionWeb source is available under the [MIT License](LICENSE). Downloaded models, tools, and media retain their own licenses.
