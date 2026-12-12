# MotionWeb: HTML/CSS Motion Graphics Editor and MP4 Exporter

MotionWeb is a browser-based editor for turning HTML and CSS animations into short MP4 videos. Start from a template or edit your own code, preview the animation, and export in landscape (16:9), portrait (9:16), or square (1:1).

## How it works

- The Node.js/Express app serves the editor and manages projects and revisions.
- Playwright renders animation frames in Chromium. FFmpeg encodes those frames as MP4. Exports are limited to 30 seconds.
- Manual editing and video export do not require an AI provider key. Optional AI editing supports local Ollama and cloud providers. Optional generated voiceover uses Python's `edge-tts`.

## Run locally

```sh
npm install
npm run setup:browser
npm start
```

Open `http://localhost:3000`. The optional settings are listed in [`.env.example`](.env.example).

## Before you share the editor

Run MotionWeb on a trusted machine and keep its port off the public internet. The server is intended as a personal workbench, not as an authenticated or multi-user service. Only render HTML and CSS you trust. Use the editor and export panel to test a short MP4 before relying on your browser and FFmpeg installation.
