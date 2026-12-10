import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { streamChat } from "./lib/ai.mjs";
import { exportVideo, getDimensions } from "./lib/exporter.mjs";
import {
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

const STARTER_HTML = `<div class="stage">
  <div class="ring"></div>
  <div class="content">
    <div class="eyebrow">MOTION WEB</div>
    <h1 class="headline">Precision in Motion.</h1>
    <p class="subcopy">Describe your vision in chat. Code streams straight into the canvas.</p>
  </div>
</div>`;

const STARTER_CSS = `.stage {
  position: relative;
  width: 100vw;
  height: 100vh;
  background: #050505;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: "Google Sans", "DM Sans", system-ui, sans-serif;
  overflow: hidden;
}

.ring {
  position: absolute;
  width: 62vmin;
  height: 62vmin;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: radial-gradient(circle, rgba(255, 255, 255, 0.08), transparent 68%);
  animation: breathe 5s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.content {
  position: relative;
  text-align: center;
  max-width: 82%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2.2vmin;
}

.eyebrow {
  font-size: 1.8vmin;
  font-weight: 600;
  letter-spacing: 0.28em;
  color: rgba(255, 255, 255, 0.72);
  padding: 1vmin 2.4vmin;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.05);
  animation: rise 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.15s both;
}

.headline {
  margin: 0;
  font-size: 8.5vmin;
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 1.04;
  animation: rise 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.45s both;
}

.subcopy {
  margin: 0;
  font-size: 2.6vmin;
  color: rgba(255, 255, 255, 0.56);
  max-width: 48ch;
  animation: rise 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.8s both;
}

@keyframes rise {
  from { opacity: 0; transform: translateY(3.2vmin); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes breathe {
  0% { transform: scale(0.75); opacity: 0; }
  45% { transform: scale(1.06); opacity: 1; }
  100% { transform: scale(1); opacity: 0.85; }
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
    settings: loadSettings(),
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
    settings: loadSettings(),
    videos: listSavedVideos(),
  });
});

app.post("/api/settings", (req, res) => {
  try {
    const updated = saveSettings(req.body || {});
    res.json({
      settings: updated,
      videos: listSavedVideos(),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to save settings.",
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
  const { message, aspectRatio = "16:9", duration = 5, fps = 120 } = req.body || {};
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
        duration: Number(duration) || 5,
        fps: Number(fps) || 120,
      },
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
      tier: result.tier,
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
      duration = 5,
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
