import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { handleChat } from "./lib/ai.mjs";
import { exportVideo, getDimensions } from "./lib/exporter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

const STARTER_HTML = `<div class="stage">
  <div class="glow"></div>
  <div class="card">
    <span class="badge">MOTIONWEB STUDIO</span>
    <h1 class="title">Pure Code.<br/>Crisp Motion.</h1>
    <p class="subtitle">Chat on the left to generate or tweak HTML &amp; CSS animations.</p>
  </div>
</div>`;

const STARTER_CSS = `.stage {
  position: relative;
  width: 100vw;
  height: 100vh;
  background: #09090b;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #ffffff;
  overflow: hidden;
}

.glow {
  position: absolute;
  width: 65vmin;
  height: 65vmin;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.35), transparent 70%);
  animation: pulse 5s ease-out both;
}

.card {
  position: relative;
  text-align: center;
  max-width: 80%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2.2vmin;
}

.badge {
  font-size: 2vmin;
  font-weight: 700;
  letter-spacing: 0.22em;
  color: #60a5fa;
  padding: 1vmin 2.4vmin;
  border-radius: 999px;
  border: 1px solid rgba(96, 165, 250, 0.35);
  background: rgba(59, 130, 246, 0.12);
  animation: fadeUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
}

.title {
  margin: 0;
  font-size: 9vmin;
  line-height: 1.05;
  font-weight: 800;
  letter-spacing: -0.03em;
  animation: fadeUp 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.55s both;
}

.subtitle {
  margin: 0;
  font-size: 2.8vmin;
  color: #a1a1aa;
  max-width: 55ch;
  animation: fadeUp 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.95s both;
}

@keyframes fadeUp {
  from { opacity: 0; transform: translateY(36px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes pulse {
  0% { transform: scale(0.75); opacity: 0.4; }
  60% { transform: scale(1.15); opacity: 1; }
  100% { transform: scale(1.05); opacity: 0.85; }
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
  res.json(state);
});

app.post("/api/code", (req, res) => {
  const { html, css } = req.body || {};
  if (typeof html === "string") state.html = html;
  if (typeof css === "string") state.css = css;
  res.json({ ok: true });
});

app.post("/api/reset", (_req, res) => {
  state = createInitialState();
  res.json(state);
});

app.post("/api/chat", async (req, res) => {
  try {
    const { message, aspectRatio = "16:9", duration = 5, fps = 30 } = req.body || {};
    if (!message || !message.trim()) {
      return res.status(400).json({ error: "Message is required." });
    }

    const { width, height } = getDimensions(aspectRatio);
    const result = await handleChat({
      message: message.trim(),
      state,
      config: { aspectRatio, width, height, duration: Number(duration) || 5, fps: Number(fps) || 30 },
    });

    state.html = result.html;
    state.css = result.css;
    state.history.push(
      { role: "user", content: message.trim() },
      { role: "assistant", content: result.reply }
    );

    res.json({
      reply: result.reply,
      analysis: result.analysis,
      html: state.html,
      css: state.css,
      tier: result.tier,
      intent: result.intent,
    });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to process chat request.",
    });
  }
});

app.post("/api/export", async (req, res) => {
  let filePath = null;
  try {
    const { html, css, aspectRatio = "16:9", duration = 5, fps = 30 } = req.body || {};
    filePath = await exportVideo({
      html: typeof html === "string" ? html : state.html,
      css: typeof css === "string" ? css : state.css,
      aspectRatio,
      duration,
      fps,
    });

    res.download(filePath, `motionweb-${Date.now()}.mp4`, (err) => {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      if (err && !res.headersSent) {
        res.status(500).json({ error: "Failed to send video file." });
      }
    });
  } catch (err) {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    console.error("Export error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Video export failed.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`MotionWeb running at http://localhost:${PORT}`);
});
