# Contributing to MotionWeb

Use Node.js 24 and npm for the same environment as CI.

```sh
npm ci --ignore-scripts
npm test
```

This test starts the editor in an isolated temporary directory with no API keys and checks its HTTP endpoints. It does not render video. To exercise MP4 export, use the [full local setup](README.md#run-locally) (including Chromium and FFmpeg), then export a one-second built-in template before testing longer clips.

Keep changes focused and include the commands and platform you verified. Do not commit real provider keys, output videos, settings, or project data. Test with built-in or synthetic inputs.
