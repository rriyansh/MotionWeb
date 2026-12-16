import "dotenv/config";
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { gzip, gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import express from "express";
import { createHttpBoundary } from "./lib/http-boundary.mjs";
import { loadTasteRules, saveTasteRules, streamChat } from "./lib/ai.mjs";
import {
  exportVideo,
  getDimensions,
  maxExportFps,
  synthesizeVoiceoverPreview,
  VOICE_OPTIONS,
} from "./lib/exporter.mjs";
import {
  createProject,
  deleteProject,
  getActiveProject,
  getVersionMeta,
  listProjects,
  redoActiveProject,
  resetActiveProject,
  switchProject,
  undoActiveProject,
  updateActiveProject,
} from "./lib/projects.mjs";
import {
  AiProviderError,
  fetchCloudModels,
  fetchLocalOllamaModels,
  PROVIDER_PRESETS,
  testAiConnection,
} from "./lib/providers.mjs";
import { extractReferenceFrames } from "./lib/reference.mjs";
import {
  getPublicSettings,
  listSavedVideos,
  loadSettings,
  resolveSavedVideo,
  saveSettings,
} from "./lib/settings.mjs";
import { normalizeStudioBrief } from "./public/studio-brief.mjs";
import { TEMPLATES } from "./lib/templates.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT?.trim() || 3000);
const HOST = process.env.MOTIONWEB_HOST?.trim() || "127.0.0.1";
if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65_535) {
  throw new Error("PORT must be an integer between 0 and 65535.");
}

app.disable("x-powered-by");
app.use(createHttpBoundary(process.env.MOTIONWEB_PUBLIC_ORIGIN));
app.use(express.json({ limit: "25mb" }));
// The shell and its measurement module both travel on the cold startup path.
function serveStartupAsset(routes, file, type) {
  const raw = fs.readFileSync(path.join(__dirname, "public", file));
  const compressed = gzipSync(raw);
  app.get(routes, (req, res) => {
    res.vary("Accept-Encoding");
    res.set("Cache-Control", "no-cache").type(type);
    if (req.acceptsEncodings("gzip", "identity") === "gzip") {
      res.set("Content-Encoding", "gzip").send(compressed);
    } else {
      res.send(raw);
    }
  });
}
serveStartupAsset(["/", "/index.html"], "index.html", "html");
serveStartupAsset("/layout-geometry.mjs", "layout-geometry.mjs", "js");
app.use(express.static(path.join(__dirname, "public")));

function projectRevision(project) {
  // Compare editable state; chat-only history and selection do not stale a draft.
  return createHash("sha256").update(JSON.stringify([
    project.id, project.html, project.css, project.voiceover || "",
    project.aspectRatio || "16:9", project.duration || 12,
  ])).digest("hex");
}

function serializeProject(project) {
  return {
    id: project.id,
    revision: projectRevision(project),
    name: project.name,
    aspectRatio: project.aspectRatio || "16:9",
    duration: project.duration || 12,
    html: project.html,
    css: project.css,
    voiceover: project.voiceover || "",
    history: project.history || [],
    ...getVersionMeta(project),
  };
}

app.get("/api/state", (req, res, next) => {
  const project = getActiveProject();
  const settings = getPublicSettings();
  const startupOnly = req.query.view === "workbench";
  const state = {
    project: serializeProject(project),
    settings: startupOnly ? { resolution: settings.resolution, defaultFps: settings.defaultFps, ai: settings.ai } : settings,
    voices: VOICE_OPTIONS,
    ...(startupOnly ? {} : {
      projects: listProjects(),
      templates: TEMPLATES.map((t) => ({ id: t.id, name: t.name, duration: t.duration })),
      providers: PROVIDER_PRESETS,
      tasteRules: loadTasteRules(),
    }),
  };
  res.vary("Accept-Encoding");
  if (req.acceptsEncodings("gzip", "identity") !== "gzip") {
    res.json(state);
    return;
  }
  // Only the startup snapshot is compressed. Streamed generation is not buffered or compressed.
  gzip(JSON.stringify(state), (error, encoded) => {
    if (error) return next(error);
    res.type("application/json").set("Content-Encoding", "gzip").send(encoded);
  });
});

app.post("/api/code", (req, res) => {
  const { projectId, revision, html, css, voiceover, aspectRatio, duration } = req.body || {};
  if (typeof projectId !== "string" || typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision)) {
    return res.status(400).json({ error: "A project ID and revision are required. Copy any unsaved edits before reloading." });
  }
  const current = getActiveProject();
  if (projectId !== current.id || revision !== projectRevision(current)) {
    return res.status(409).json({
      error: "The active project changed or was edited elsewhere. Your draft was not saved. Copy your edits before reopening the project.",
    });
  }
  const updated = updateActiveProject((p) => {
    if (typeof html === "string") p.html = html;
    if (typeof css === "string") p.css = css;
    if (typeof voiceover === "string") p.voiceover = voiceover;
    if (aspectRatio) p.aspectRatio = aspectRatio;
    if (duration) p.duration = Math.min(30, Math.max(1, Number(duration) || 12));
  }, true);
  res.json({ ok: true, project: serializeProject(updated) });
});

app.post("/api/history/undo", (_req, res) => {
  res.json({ project: serializeProject(undoActiveProject()) });
});

app.post("/api/history/redo", (_req, res) => {
  res.json({ project: serializeProject(redoActiveProject()) });
});

app.post("/api/reset", (req, res) => {
  const updated = resetActiveProject(req.body?.templateId || "motion-web-intro");
  res.json({ project: serializeProject(updated) });
});

app.get("/api/projects", (_req, res) => {
  res.json(listProjects());
});

app.post("/api/projects", (req, res) => {
  const created = createProject({
    name: req.body?.name || "Untitled",
    templateId: req.body?.templateId || "motion-web-intro",
  });
  res.json({ project: serializeProject(created), projects: listProjects() });
});

app.post("/api/projects/:id/select", (req, res) => {
  try {
    const active = switchProject(req.params.id);
    res.json({ project: serializeProject(active), projects: listProjects() });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : "Not found." });
  }
});

app.delete("/api/projects/:id", (req, res) => {
  const active = deleteProject(req.params.id);
  res.json({ project: serializeProject(active), projects: listProjects() });
});

app.get("/api/memory", (_req, res) => {
  res.json({ rules: loadTasteRules() });
});

app.post("/api/memory", (req, res) => {
  res.json({ rules: saveTasteRules(req.body?.rules || "") });
});

app.get("/api/settings", (_req, res) => {
  res.json({
    settings: getPublicSettings(),
    videos: listSavedVideos(),
    projects: listProjects(),
    templates: TEMPLATES.map((t) => ({ id: t.id, name: t.name, duration: t.duration })),
    tasteRules: loadTasteRules(),
  });
});

app.post("/api/settings", (req, res) => {
  try {
    saveSettings(req.body || {});
    res.json({ settings: getPublicSettings(), videos: listSavedVideos() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save." });
  }
});

app.post("/api/ai/models/cloud", async (req, res) => {
  try {
    const result = await fetchCloudModels(req.body || {}, loadSettings().ai);
    res.json(result);
  } catch (err) {
    res.status(err instanceof AiProviderError ? err.status : 400).json({
      error: err instanceof Error ? err.message : "Failed to fetch models.",
    });
  }
});

app.get("/api/ai/models/local", async (_req, res) => {
  try {
    res.json(await fetchLocalOllamaModels());
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Ollama unreachable.",
    });
  }
});

app.post("/api/ai/config", (req, res) => {
  try {
    const { mode, provider, apiKey, baseUrl, model, clearKey, freeOnly, allowCloudText } = req.body || {};
    saveSettings({ ai: { mode, provider, apiKey, baseUrl, model, clearKey, freeOnly, allowCloudText } });
    res.json({ settings: getPublicSettings() });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to save AI config.",
    });
  }
});

app.post("/api/ai/test", async (_req, res) => {
  try {
    const settings = loadSettings();
    const result = await testAiConnection(settings.ai);
    res.json({ ...result, ai: getPublicSettings().ai });
  } catch (err) {
    res.status(err instanceof AiProviderError ? err.status : 400).json({
      error: err instanceof Error ? err.message : "Connection test failed.",
    });
  }
});

app.post("/api/voiceover/preview", async (req, res) => {
  try {
    const { text, voice } = req.body || {};
    const { buffer, durationSeconds } = await synthesizeVoiceoverPreview({ text, voice });
    res.setHeader("Content-Type", "audio/mpeg");
    if (durationSeconds) res.setHeader("X-Audio-Duration", String(durationSeconds.toFixed(2)));
    res.send(buffer);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Voiceover preview failed.",
    });
  }
});

app.get("/api/storage/:filename", (req, res) => {
  const found = resolveSavedVideo(req.params.filename);
  if (!found) return res.status(404).json({ error: "Not found." });
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.download(found.fullPath, found.safeName);
});

app.delete("/api/storage/:filename", (req, res) => {
  const found = resolveSavedVideo(req.params.filename);
  if (!found) return res.status(404).json({ error: "Not found." });
  fs.unlinkSync(found.fullPath);
  res.json({ ok: true, videos: listSavedVideos() });
});

let generationActive = false;

app.post("/api/chat/stream", async (req, res) => {
  const settings = loadSettings();
  const {
    message, aspectRatio = "16:9", duration = 12, fps = settings.defaultFps, reference, allowCloudReference,
  } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message is required." });
  }
  if (message.length > 12_000) {
    return res.status(400).json({ error: "The prompt must be 12,000 characters or fewer." });
  }
  if (!["16:9", "9:16", "1:1"].includes(aspectRatio) ||
      typeof duration !== "number" || !Number.isFinite(duration) || duration < 1 || duration > 30 ||
      ![30, 60, 120].includes(fps)) {
    return res.status(400).json({ error: "Choose a valid aspect ratio, a duration of 1–30 seconds, and 30, 60, or 120 FPS." });
  }
  if (reference != null && (typeof reference !== "object" ||
      typeof reference.dataUrl !== "string" || !reference.dataUrl ||
      reference.dataUrl.length > 12 * 1024 * 1024)) {
    return res.status(400).json({ error: "Reference must be an encoded media attachment under 12 MiB." });
  }
  if (reference?.dataUrl && /^\/(?:script|studio)(?:\s|$)/i.test(message.trim())) {
    return res.status(400).json({ error: "Remove the reference attachment to use /script locally." });
  }
  let studioBrief;
  try {
    studioBrief = normalizeStudioBrief(req.body?.studioBrief);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (generationActive) {
    res.setHeader("Retry-After", "1");
    return res.status(429).json({ error: "A generation is running. Stop it or wait for it to finish." });
  }
  if (reference?.dataUrl &&
      (settings.ai.mode !== "api" || !settings.ai.apiKey || allowCloudReference !== true)) {
    return res.status(400).json({
      error: "Reference media stays local by default. Cloud reference requests require explicit consent.",
    });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  generationActive = true;

  const controller = new AbortController();
  // Listen on res (not req) because req emits "close" as soon as POST body parsing finishes
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const sendEvent = (payload) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const project = getActiveProject();
    const { width, height } = getDimensions(aspectRatio, settings.resolution);

    let referenceFrames = [];
    if (reference?.dataUrl) {
      sendEvent({ type: "phase", phase: "analysis", label: "Extracting keyframes..." });
      referenceFrames = extractReferenceFrames(reference);
    }

    const result = await streamChat({
      message: message.trim(),
      studioBrief,
      studioLook: req.body?.studioLook,
      project,
      config: {
        aspectRatio,
        width,
        height,
        duration,
        fps,
      },
      aiConfig: settings.ai,
      referenceFrames,
      signal: controller.signal,
      onEvent: sendEvent,
    });

    if (controller.signal.aborted) return;
    const current = getActiveProject();
    if (current.id !== project.id || current.html !== project.html || current.css !== project.css ||
        current.voiceover !== project.voiceover || current.duration !== project.duration || current.aspectRatio !== project.aspectRatio) {
      sendEvent({ type: "error", error: "The project changed during generation. Retry against the current version." });
      return;
    }
    const updated = updateActiveProject((p) => {
      if (result.codeUpdated) {
        p.aspectRatio = aspectRatio;
        p.duration = duration;
        p.html = result.html;
        p.css = result.css;
        if (result.voiceover !== null) p.voiceover = result.voiceover;
      }
      p.history.push(
        { role: "user", content: message.trim() },
        { role: "assistant", content: result.reply }
      );
      if (p.history.length > 40) p.history = p.history.slice(-40);
    }, result.codeUpdated);

    sendEvent({
      type: "done",
      intent: result.intent,
      reply: result.reply,
      memoryAdded: result.memoryAdded,
      codeUpdated: result.codeUpdated,
      project: serializeProject(updated),
    });
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error("[Motion Web] Chat error:", err);
      sendEvent({
        type: "error",
        error: err instanceof Error ? err.message : "Generation failed.",
      });
    }
  } finally {
    generationActive = false;
    if (!res.writableEnded) res.end();
  }
});

// The editor is single-user, but multiple tabs can still start exports.
let exportActive = false;

app.post("/api/export/stream", async (req, res) => {
  if (exportActive) {
    // Keep the established SSE contract so the Export button shows the reason.
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-store");
    return res.end(`data: ${JSON.stringify({
      type: "error",
      error: "Another export is running. Wait for it to finish, or cancel it in the tab that started it.",
    })}\n\n`);
  }
  const settings = loadSettings();
  const project = getActiveProject();
  const {
    html,
    css,
    aspectRatio = project.aspectRatio || "16:9",
    duration = project.duration || 12,
    format = "mp4",
    fps = Math.min(settings.defaultFps, maxExportFps(format)),
    resolution = settings.resolution,
    voiceover = "",
    voice = "slt",
    audioCues = [],
    geometryCheck = ["mp4","webm","gif","png-sequence"].includes(format) &&
      /\bdata-motion-layout=["']studio["']/.test(typeof html === "string" ? html : project.html) ? "strict" : "off",
  } = req.body || {};

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  exportActive = true;

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const sendEvent = (payload) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const { fileName, format: exportedFormat, duration: exportedDuration } = await exportVideo({
      html: typeof html === "string" ? html : project.html,
      css: typeof css === "string" ? css : project.css,
      aspectRatio,
      duration,
      fps,
      resolution,
      format,
      voiceover,
      voice,
      audioCues,
      geometryCheck,
      onGeometry: (report) => sendEvent({ type: "geometry", report }),
      signal: controller.signal,
      onProgress: (prog) => sendEvent({ type: "progress", ...prog }),
    });

    sendEvent({
      type: "done",
      fileName,
      format: exportedFormat,
      duration: exportedDuration,
      downloadUrl: `/api/storage/${encodeURIComponent(fileName)}`,
    });
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error("[Motion Web] Export error:", err);
      sendEvent({
        type: "error",
        error: err instanceof Error ? err.message : "Video export failed.",
      });
    }
  } finally {
    exportActive = false;
    if (!res.writableEnded) res.end();
  }
});

const server = app.listen(PORT, HOST, () => {
  const address = server.address();
  const ip = address.address.includes(":") ? `[${address.address}]` : address.address;
  const s = loadSettings();
  console.log(
    `Motion Web running at http://${ip}:${address.port} [${s.ai.mode === "api" ? `${s.ai.provider}:${s.ai.model}` : `local:${s.ai.model}`}]`
  );
});
