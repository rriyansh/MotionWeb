import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectProviderFromKey, PROVIDER_PRESETS, resolveEndpoint } from "./providers.mjs";
import { SOURCE_EXTENSIONS } from "./source-export.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const settingsFile = path.join(rootDir, "settings.json");

const RESOLUTIONS = ["720p", "1080p", "4k"];
const EXPORT_SUFFIXES = new Set([
  ".mp4", ".webm", ".gif", ".zip", ...Object.values(SOURCE_EXTENSIONS).map((extension) => "." + extension),
]);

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
  return `${key.slice(0, 7)}••••••${key.slice(-4)}`;
}

function normalizeCloudAi(provider, apiKey, baseUrl, model) {
  const validCloudProvider =
    provider && provider !== "auto" && provider !== "ollama" && PROVIDER_PRESETS[provider]
      ? provider
      : detectProviderFromKey(apiKey);

  const endpoint = resolveEndpoint(validCloudProvider, baseUrl);
  return {
    mode: "api",
    provider: validCloudProvider,
    apiKey,
    baseUrl: endpoint.baseUrl,
    model: String(model || "").trim(),
  };
}

export function loadSettings() {
  try {
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, "utf-8"));
      const ai = parsed.ai || {};
      const key = typeof ai.apiKey === "string" ? ai.apiKey.trim() : "";
      const isApi = Boolean(key) && ai.mode === "api";

      return {
        storageDir: expandPath(parsed.storageDir || DEFAULT_SETTINGS.storageDir),
        resolution: RESOLUTIONS.includes(parsed.resolution) ? parsed.resolution : DEFAULT_SETTINGS.resolution,
        defaultFps: [30, 60, 120].includes(Number(parsed.defaultFps))
          ? Number(parsed.defaultFps)
          : 120,
        ai: isApi
          ? normalizeCloudAi(ai.provider, key, ai.baseUrl, ai.model)
          : {
              mode: "local",
              provider: "ollama",
              apiKey: "",
              baseUrl: process.env.LOCAL_OLLAMA_URL || "http://localhost:11434",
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
    resolution: RESOLUTIONS.includes(partial.resolution) ? partial.resolution : current.resolution,
    defaultFps: [30, 60, 120].includes(Number(partial.defaultFps))
      ? Number(partial.defaultFps)
      : current.defaultFps,
    ai: { ...current.ai },
  };

  if (partial.ai && typeof partial.ai === "object") {
    if (partial.ai.clearKey || partial.ai.mode === "local") {
      next.ai = {
        mode: "local",
        provider: "ollama",
        apiKey: "",
        baseUrl: process.env.LOCAL_OLLAMA_URL || "http://localhost:11434",
        model:
          (typeof partial.ai.model === "string" && partial.ai.model.trim()) ||
          process.env.LOCAL_DEFAULT_MODEL ||
          "qwen2.5-coder:3b",
      };
    } else {
      const incomingKey =
        typeof partial.ai.apiKey === "string" ? partial.ai.apiKey.trim() : "";
      const finalKey = incomingKey || current.ai.apiKey;
      const finalModel =
        (typeof partial.ai.model === "string" && partial.ai.model.trim()) ||
        (current.ai.mode === "api" ? current.ai.model : "");

      if (!finalKey) {
        throw new Error("Enter a valid API key.");
      }
      if (!finalModel) {
        throw new Error("Select a model first.");
      }

      const rawProvider =
        partial.ai.provider && partial.ai.provider !== "auto" && partial.ai.provider !== "ollama"
          ? partial.ai.provider
          : incomingKey
            ? detectProviderFromKey(incomingKey)
            : current.ai.provider;

      next.ai = normalizeCloudAi(
        rawProvider,
        finalKey,
        partial.ai.baseUrl || (rawProvider === current.ai.provider ? current.ai.baseUrl : ""),
        finalModel
      );

      if (!next.ai.baseUrl) {
        throw new Error("Base URL is required for Custom provider.");
      }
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
    .filter((entry) => entry.isFile() && EXPORT_SUFFIXES.has(path.extname(entry.name).toLowerCase()))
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
  if (safeName !== fileName || !EXPORT_SUFFIXES.has(path.extname(safeName).toLowerCase())) return null;
  if (!fs.lstatSync(fullPath, { throwIfNoEntry: false })?.isFile()) return null;
  return { fullPath, safeName };
}
