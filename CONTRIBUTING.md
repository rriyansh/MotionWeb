# Contributing to MotionWeb

Use Node.js 24 and npm for the same environment as CI.

```sh
npm ci --ignore-scripts
npm test
```

This test starts the editor in an isolated temporary directory with no API keys and checks its HTTP endpoints. It does not render video. To exercise MP4 export, use the [full local setup](README.md#run-locally) (including Chromium and FFmpeg), then export a one-second built-in template before testing longer clips.

Keep changes focused and include the commands and platform you verified. Do not commit real provider keys, output videos, settings, or project data. Test with built-in or synthetic inputs.

## Optional commit-message hook

To use the versioned hook on Node.js 24, first run
`git config --show-origin --get core.hooksPath` and check
`git rev-parse --git-path hooks/commit-msg` for any existing local hook.
Do not switch hook paths if you rely on existing hooks without migrating them.

If you have no existing hook setup, run:

```sh
git config --local core.hooksPath .githooks
```

Git runs `.githooks/commit-msg`, which invokes an explicit ES module and
rejects messages without a subject after stripping Git comments. To migrate
a locally installed hook, first back it up and retain any additional rules
you need; a fresh clone cannot reproduce those local rules.
