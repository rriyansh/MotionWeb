import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { streamChat } from "./lib/ai.mjs";
import { exportVideo, getDimensions } from "./lib/exporter.mjs";
import { detectProviderFromKey, fetchAvailableModels, PROVIDER_PRESETS } from "./lib/providers.mjs";
import {
  getPublicSettings,
  listSavedVideos,
  loadSettings,
  resolveSavedVideo,
  saveSettings,
} from "./lib/settings.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

const STARTER_HTML = `<div class="mw-stage">
  <div class="orb orb-1"></div>
  <div class="orb orb-2"></div>
  <div class="grid-veil"></div>

  <section class="scene scene-1">
    <div class="pill">MOTION WEB STUDIO</div>
    <h1 class="hero-title">
      <span class="word word-1">Precision</span>
      <span class="word word-2">in</span>
      <span class="word word-3">Motion.</span>
    </h1>
    <p class="hero-sub">Describe your vision in chat. Studio code renders live in seconds.</p>
  </section>

  <section class="scene scene-2">
    <div class="s2-header">
      <span class="s2-tag">HOW IT WORKS</span>
      <h2 class="s2-title">From idea to 120 FPS video.</h2>
    </div>
    <div class="steps-row">
      <div class="step-card card-1">
        <div class="step-num">01</div>
        <h3>Prompt Naturally</h3>
        <p>Chat with any cloud AI model or run completely local.</p>
      </div>
      <div class="step-card card-2">
        <div class="step-num">02</div>
        <h3>Live Code Engine</h3>
        <p>Pure HTML &amp; CSS streams directly into your canvas.</p>
      </div>
      <div class="step-card card-3">
        <div class="step-num">03</div>
        <h3>Studio Export</h3>
        <p>Frame-accurate MP4 saved straight to your storage.</p>
      </div>
    </div>
    <div class="progress-track"><div class="progress-fill"></div></div>
  </section>

  <section class="scene scene-3">
    <div class="logo-badge">
      <svg viewBox="0 0 64 64" fill="none" xmlns="[http://www.w3.org/2000/svg](http://www.w3.org/2000/svg)">
        <defs>
          <linearGradient id="mwMark" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#18181b" />
            <stop offset="100%" stop-color="#6d4aff" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="56" height="56" rx="18" fill="url(#mwMark)" />
        <path d="M18 43V21L32 33L46 21V43" stroke="#ffffff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="32" cy="43" r="3.2" fill="#d8cbf5" />
      </svg>
    </div>
    <h2 class="finale-title">Motion Web</h2>
    <p class="finale-sub">Start typing on the left to build your first scene.</p>
  </section>
</div>`;

const STARTER_CSS = `.mw-stage {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  font-family: "Google Sans", "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
  background: linear-gradient(135deg, #ffffff 0%, #f3f2f8 38%, #e8e1f8 72%, #d9cdf5 100%);
  color: #14141a;
}

.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(8vmin);
  pointer-events: none;
}

.orb-1 {
  width: 68vmin;
  height: 68vmin;
  top: -18vmin;
  right: -12vmin;
  background: radial-gradient(circle, rgba(147, 112, 255, 0.34), rgba(210, 198, 250, 0.08) 68%, transparent);
  animation: orbFloatOne 12s ease-in-out 0s both;
}

.orb-2 {
  width: 60vmin;
  height: 60vmin;
  bottom: -20vmin;
  left: -10vmin;
  background: radial-gradient(circle, rgba(168, 162, 185, 0.35), rgba(255, 255, 255, 0.1) 70%, transparent);
  animation: orbFloatTwo 12s ease-in-out 0s both;
}

.grid-veil {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(20, 20, 26, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(20, 20, 26, 0.035) 1px, transparent 1px);
  background-size: 6vmin 6vmin;
  mask-image: radial-gradient(circle at center, rgba(0, 0, 0, 0.75) 20%, transparent 80%);
}

.scene {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 7vmin;
  text-align: center;
}

/* Single timeline per scene guarantees conflict-free frame scrubbing */
.scene-1 {
  animation: sceneOneLife 12s cubic-bezier(0.22, 1, 0.36, 1) 0s both;
}

.scene-2 {
  animation: sceneTwoLife 12s cubic-bezier(0.22, 1, 0.36, 1) 0s both;
}

.scene-3 {
  animation: sceneThreeLife 12s cubic-bezier(0.22, 1, 0.36, 1) 0s both;
}

.pill {
  font-size: 1.8vmin;
  font-weight: 700;
  letter-spacing: 0.24em;
  color: #5b43c9;
  padding: 1.1vmin 2.8vmin;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(109, 74, 255, 0.22);
  box-shadow: 0 1vmin 3vmin rgba(109, 74, 255, 0.08);
  margin-bottom: 3vmin;
  animation: popRise 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.15s both;
}

.hero-title {
  margin: 0;
  font-size: 9.2vmin;
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 1.06;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.26em;
}

.word {
  display: inline-block;
}

.word-1 {
  color: #111116;
  animation: flyInLeft 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.35s both;
}

.word-2 {
  color: #6b6b7a;
  font-weight: 500;
  animation: popSpring 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.65s both;
}

.word-3 {
  background: linear-gradient(120deg, #1a1a22 10%, #7353f5 90%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: flyInUp 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.85s both;
}

.hero-sub {
  margin: 3vmin 0 0;
  font-size: 2.7vmin;
  font-weight: 400;
  color: #525263;
  max-width: 46ch;
  line-height: 1.45;
  animation: popRise 0.85s cubic-bezier(0.16, 1, 0.3, 1) 1.25s both;
}

.s2-header {
  margin-bottom: 4.2vmin;
}

.s2-tag {
  display: inline-block;
  font-size: 1.6vmin;
  font-weight: 700;
  letter-spacing: 0.24em;
  color: #6d4aff;
  margin-bottom: 1.2vmin;
  animation: popRise 0.7s cubic-bezier(0.16, 1, 0.3, 1) 4.15s both;
}

.s2-title {
  margin: 0;
  font-size: 5.8vmin;
  font-weight: 700;
  letter-spacing: -0.035em;
  color: #121218;
  animation: popRise 0.8s cubic-bezier(0.16, 1, 0.3, 1) 4.3s both;
}

.steps-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2.4vmin;
  width: 100%;
  max-width: 86vw;
}

.step-card {
  text-align: left;
  padding: 3.2vmin 2.8vmin;
  border-radius: 3vmin;
  background: rgba(255, 255, 255, 0.68);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.9);
  box-shadow:
    0 2vmin 5vmin rgba(95, 76, 165, 0.09),
    inset 0 1px 0 rgba(255, 255, 255, 0.95);
}

.card-1 {
  animation: cardLift 0.85s cubic-bezier(0.16, 1, 0.3, 1) 4.55s both;
}

.card-2 {
  animation: cardLift 0.85s cubic-bezier(0.16, 1, 0.3, 1) 4.95s both;
}

.card-3 {
  animation: cardLift 0.85s cubic-bezier(0.16, 1, 0.3, 1) 5.35s both;
}

.step-num {
  font-size: 2vmin;
  font-weight: 700;
  color: #6d4aff;
  margin-bottom: 1.4vmin;
}

.step-card h3 {
  margin: 0 0 1vmin;
  font-size: 2.8vmin;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #14141a;
}

.step-card p {
  margin: 0;
  font-size: 2vmin;
  line-height: 1.45;
  color: #5b5b6b;
}

.progress-track {
  margin-top: 4.5vmin;
  width: 34vmin;
  height: 0.65vmin;
  border-radius: 999px;
  background: rgba(20, 20, 26, 0.09);
  overflow: hidden;
  animation: popRise 0.6s ease 5.1s both;
}

.progress-fill {
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, #18181f, #7c5cff);
  animation: progressDraw 2.6s cubic-bezier(0.22, 1, 0.36, 1) 5.2s both;
}

.logo-badge {
  width: 14vmin;
  height: 14vmin;
  margin-bottom: 3vmin;
  filter: drop-shadow(0 2vmin 4vmin rgba(109, 74, 255, 0.24));
  animation: badgePop 0.9s cubic-bezier(0.16, 1, 0.3, 1) 8.55s both;
}

.logo-badge svg {
  width: 100%;
  height: 100%;
  display: block;
}

.finale-title {
  margin: 0;
  font-size: 8.2vmin;
  font-weight: 700;
  letter-spacing: -0.04em;
  color: #111116;
  animation: popRise 0.85s cubic-bezier(0.16, 1, 0.3, 1) 8.95s both;
}

.finale-sub {
  margin: 2vmin 0 0;
  font-size: 2.6vmin;
  color: #555568;
  padding: 1.2vmin 3vmin;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(109, 74, 255, 0.18);
  animation: popRise 0.85s cubic-bezier(0.16, 1, 0.3, 1) 9.35s both;
}

@keyframes orbFloatOne {
  0% { transform: translate(0, 0) scale(0.9); }
  50% { transform: translate(-8vmin, 6vmin) scale(1.12); }
  100% { transform: translate(-3vmin, 2vmin) scale(1); }
}

@keyframes orbFloatTwo {
  0% { transform: translate(0, 0) scale(0.95); }
  50% { transform: translate(8vmin, -5vmin) scale(1.1); }
  100% { transform: translate(4vmin, -2vmin) scale(1); }
}

@keyframes sceneOneLife {
  0% { opacity: 1; transform: scale(1); filter: blur(0px); }
  29% { opacity: 1; transform: scale(1); filter: blur(0px); }
  34.5% { opacity: 0; transform: scale(0.94); filter: blur(10px); }
  100% { opacity: 0; transform: scale(0.94); filter: blur(10px); }
}

@keyframes sceneTwoLife {
  0% { opacity: 0; transform: scale(1.04); filter: blur(8px); }
  33% { opacity: 0; transform: scale(1.04); filter: blur(8px); }
  37% { opacity: 1; transform: scale(1); filter: blur(0px); }
  66% { opacity: 1; transform: scale(1); filter: blur(0px); }
  71% { opacity: 0; transform: scale(0.95); filter: blur(10px); }
  100% { opacity: 0; transform: scale(0.95); filter: blur(10px); }
}

@keyframes sceneThreeLife {
  0% { opacity: 0; transform: scale(1.05); filter: blur(10px); }
  69% { opacity: 0; transform: scale(1.05); filter: blur(10px); }
  74% { opacity: 1; transform: scale(1); filter: blur(0px); }
  100% { opacity: 1; transform: scale(1); filter: blur(0px); }
}

@keyframes flyInLeft {
  from { opacity: 0; transform: translate(-9vmin, 3vmin) scale(0.86); filter: blur(6px); }
  to { opacity: 1; transform: translate(0, 0) scale(1); filter: blur(0px); }
}

@keyframes popSpring {
  0% { opacity: 0; transform: translateY(4vmin) scale(0.75); }
  70% { opacity: 1; transform: translateY(-0.6vmin) scale(1.04); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes flyInUp {
  from { opacity: 0; transform: translateY(7vmin) scale(0.92); filter: blur(6px); }
  to { opacity: 1; transform: translateY(0) scale(1); filter: blur(0px); }
}

@keyframes popRise {
  from { opacity: 0; transform: translateY(3vmin); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes cardLift {
  from { opacity: 0; transform: translateY(5vmin) scale(0.94); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes progressDraw {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

@keyframes badgePop {
  0% { opacity: 0; transform: scale(0.55) rotate(-10deg); }
  72% { opacity: 1; transform: scale(1.06) rotate(2deg); }
  100% { opacity: 1; transform: scale(1) rotate(0deg); }
}`;

function createInitialState() {
  return {
    html: STARTER_HTML,
    css: STARTER_CSS,
    history: [],
  };
}

let state = createInitialState();

app.get("/api/state", (_req, res) => {
  res.json({
    html: state.html,
    css: state.css,
    settings: getPublicSettings(),
    providers: PROVIDER_PRESETS,
  });
});

app.post("/api/code", (req, res) => {
  const { html, css } = req.body || {};
  if (typeof html === "string") state.html = html;
  if (typeof css === "string") state.css = css;
  res.json({ ok: true });
});

app.post("/api/reset", (_req, res) => {
  state = createInitialState();
  res.json({ html: state.html, css: state.css });
});

app.get("/api/settings", (_req, res) => {
  res.json({
    settings: getPublicSettings(),
    videos: listSavedVideos(),
  });
});

app.post("/api/settings", (req, res) => {
  try {
    saveSettings(req.body || {});
    res.json({
      settings: getPublicSettings(),
      videos: listSavedVideos(),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to save settings.",
    });
  }
});

app.post("/api/ai/models", async (req, res) => {
  try {
    const current = loadSettings();
    const { provider, apiKey, baseUrl, useSavedKey } = req.body || {};
    const effectiveKey =
      typeof apiKey === "string" && apiKey.trim()
        ? apiKey.trim()
        : useSavedKey
          ? current.ai.apiKey
          : "";

    const detected =
      provider && provider !== "auto" ? provider : detectProviderFromKey(effectiveKey);

    const result = await fetchAvailableModels({
      provider: detected,
      apiKey: effectiveKey,
      baseUrl: baseUrl || (detected === current.ai.provider ? current.ai.baseUrl : ""),
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to fetch models.",
    });
  }
});

app.post("/api/ai/config", (req, res) => {
  try {
    const { mode, provider, apiKey, baseUrl, model, clearKey } = req.body || {};
    saveSettings({
      ai: { mode, provider, apiKey, baseUrl, model, clearKey },
    });
    res.json({ settings: getPublicSettings() });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to save AI configuration.",
    });
  }
});

app.get("/api/storage/:filename", (req, res) => {
  const found = resolveSavedVideo(req.params.filename);
  if (!found) {
    return res.status(404).json({ error: "Video not found." });
  }
  res.download(found.fullPath, found.safeName);
});

app.delete("/api/storage/:filename", (req, res) => {
  const found = resolveSavedVideo(req.params.filename);
  if (!found) {
    return res.status(404).json({ error: "Video not found." });
  }
  fs.unlinkSync(found.fullPath);
  res.json({ ok: true, videos: listSavedVideos() });
});

app.post("/api/chat/stream", async (req, res) => {
  const { message, aspectRatio = "16:9", duration = 12, fps = 120 } = req.body || {};
  if (!message || !message.trim()) {
    return res.status(400).json({ error: "Message is required." });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const sendEvent = (payload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const settings = loadSettings();
    const { width, height } = getDimensions(aspectRatio, settings.resolution);

    const result = await streamChat({
      message: message.trim(),
      state,
      config: {
        aspectRatio,
        width,
        height,
        duration: Number(duration) || 12,
        fps: Number(fps) || 120,
      },
      aiConfig: settings.ai,
      onEvent: sendEvent,
    });

    state.html = result.html;
    state.css = result.css;
    state.history.push(
      { role: "user", content: message.trim() },
      { role: "assistant", content: result.reply }
    );

    sendEvent({
      type: "done",
      intent: result.intent,
      reply: result.reply,
      html: state.html,
      css: state.css,
      codeUpdated: result.codeUpdated,
    });
  } catch (err) {
    console.error("Stream error:", err);
    sendEvent({
      type: "error",
      error: err instanceof Error ? err.message : "Generation failed.",
    });
  } finally {
    res.end();
  }
});

app.post("/api/export", async (req, res) => {
  try {
    const settings = loadSettings();
    const {
      html,
      css,
      aspectRatio = "16:9",
      duration = 12,
      fps = settings.defaultFps,
    } = req.body || {};

    const { outputPath, fileName } = await exportVideo({
      html: typeof html === "string" ? html : state.html,
      css: typeof css === "string" ? css : state.css,
      aspectRatio,
      duration,
      fps,
      resolution: settings.resolution,
    });

    res.setHeader("X-Saved-File", fileName);
    res.download(outputPath, fileName);
  } catch (err) {
    console.error("Export error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Video export failed.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`Motion Web running at http://localhost:${PORT}`);
});
