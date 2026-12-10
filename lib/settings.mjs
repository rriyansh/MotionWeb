import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const settingsFile = path.join(rootDir, "settings.json");

const DEFAULT_SETTINGS = {
  storageDir: path.join(rootDir, "exports"),
  resolution: "720p",
  defaultFps: 120,
  ai: {
    mode: "local",
    provider: "ollama",
    apiKey: "",
    baseUrl: process.env.LOCAL_OLLAMA_URL || "http://localhost:11434",
    model: process.env.LOCAL_DEFAULT_MODEL || "qwen2.5-coder:3b",
  },
};

export function expandPath(inputPath) {
  if (!inputPath || typeof inputPath !== "string") {
    return DEFAULT_SETTINGS.storageDir;
  }
  const trimmed = inputPath.trim();
  if (!trimmed) return DEFAULT_SETTINGS.storageDir;
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(rootDir, trimmed);
}

export function maskApiKey(key) {
  if (!key || key.length < 10) return key ? "••••••••" : "";
  return `${key.slice(0, 6)}••••••${key.slice(-4)}`;
}

export function loadSettings() {
  try {
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, "utf-8"));
      const ai = parsed.ai || {};
      const hasKey = Boolean(ai.apiKey && String(ai.apiKey).trim());

      return {
        storageDir: expandPath(parsed.storageDir || DEFAULT_SETTINGS.storageDir),
        resolution: parsed.resolution === "1080p" ? "1080p" : "720p",
        defaultFps: [30, 60, 120].includes(Number(parsed.defaultFps))
          ? Number(parsed.defaultFps)
          : 120,
        ai: {
          mode: hasKey && ai.mode === "api" ? "api" : "local",
          provider: ai.provider || (hasKey ? "openai" : "ollama"),
          apiKey: hasKey ? String(ai.apiKey).trim() : "",
          baseUrl: ai.baseUrl || DEFAULT_SETTINGS.ai.baseUrl,
          model: ai.model || DEFAULT_SETTINGS.ai.model,
        },
      };
    }
  } catch {
    // Fall back to defaults if settings.json is unreadable
  }

  return {
    ...DEFAULT_SETTINGS,
    ai: { ...DEFAULT_SETTINGS.ai },
  };
}

export function getPublicSettings() {
  const s = loadSettings();
  return {
    storageDir: s.storageDir,
    resolution: s.resolution,
    defaultFps: s.defaultFps,
    ai: {
      mode: s.ai.mode,
      provider: s.ai.provider,
      baseUrl: s.ai.baseUrl,
      model: s.ai.model,
      hasApiKey: Boolean(s.ai.apiKey),
      maskedKey: maskApiKey(s.ai.apiKey),
    },
  };
}

export function saveSettings(partial) {
  const current = loadSettings();
  const next = {
    storageDir: partial.storageDir ? expandPath(partial.storageDir) : current.storageDir,
    resolution:
      partial.resolution === "1080p"
        ? "1080p"
        : partial.resolution === "720p"
          ? "720p"
          : current.resolution,
    defaultFps: [30, 60, 120].includes(Number(partial.defaultFps))
      ? Number(partial.defaultFps)
      : current.defaultFps,
    ai: { ...current.ai },
  };

  if (partial.ai && typeof partial.ai === "object") {
    const incomingKey =
      typeof partial.ai.apiKey === "string" ? partial.ai.apiKey.trim() : undefined;

    if (partial.ai.clearKey) {
      next.ai.apiKey = "";
      next.ai.mode = "local";
      next.ai.provider = "ollama";
      next.ai.baseUrl = process.env.LOCAL_OLLAMA_URL || "http://localhost:11434";
      next.ai.model = partial.ai.model || process.env.LOCAL_DEFAULT_MODEL || "qwen2.5-coder:3b";
    } else {
      if (incomingKey !== undefined && incomingKey !== "") {
        next.ai.apiKey = incomingKey;
      }
      if (partial.ai.provider) next.ai.provider = partial.ai.provider;
      if (typeof partial.ai.baseUrl === "string" && partial.ai.baseUrl.trim()) {
        next.ai.baseUrl = partial.ai.baseUrl.trim().replace(/\/+$/, "");
      }
      if (typeof partial.ai.model === "string" && partial.ai.model.trim()) {
        next.ai.model = partial.ai.model.trim();
      }
      next.ai.mode =
        partial.ai.mode === "local" || !next.ai.apiKey ? "local" : "api";
    }
  }

  fs.mkdirSync(next.storageDir, { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(next, null, 2) + "\n", "utf-8");
  return next;
}

export function ensureStorageDir() {
  const { storageDir } = loadSettings();
  fs.mkdirSync(storageDir, { recursive: true });
  return storageDir;
}

export function listSavedVideos() {
  const dir = ensureStorageDir();
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp4"))
    .map((entry) => {
      const fullPath = path.join(dir, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        name: entry.name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function resolveSavedVideo(fileName) {
  const dir = ensureStorageDir();
  const safeName = path.basename(fileName);
  const fullPath = path.join(dir, safeName);
  if (!fullPath.startsWith(dir) || !fs.existsSync(fullPath)) {
    return null;
  }
  return { fullPath, safeName };
}
