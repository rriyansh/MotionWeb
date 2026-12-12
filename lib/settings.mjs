import fs from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepareCloudConnection, validateCloudModel } from "./providers.mjs";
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
  defaultFps: 30,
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
  return key ? "••••••••" : "";
}

function normalizeCloudAi(input, saved) {
  const { provider, apiKey, baseUrl, freeOnly } = prepareCloudConnection(input, saved);
  const model = validateCloudModel(provider, input.model, freeOnly);
  return { mode: "api", provider, apiKey, baseUrl, model, freeOnly };
}

export function loadSettings() {
  try {
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, "utf-8"));
      const ai = parsed.ai || {};
      const key = typeof ai.apiKey === "string" ? ai.apiKey.trim() : "";
      const isApi = ai.mode === "api" && (Boolean(key) || ai.provider === "kilo");

      return {
        storageDir: expandPath(parsed.storageDir || DEFAULT_SETTINGS.storageDir),
        resolution: RESOLUTIONS.includes(parsed.resolution) ? parsed.resolution : DEFAULT_SETTINGS.resolution,
        defaultFps: [30, 60, 120].includes(Number(parsed.defaultFps))
          ? Number(parsed.defaultFps)
          : DEFAULT_SETTINGS.defaultFps,
        ai: isApi
          ? normalizeCloudAi({
              provider: ai.provider, apiKey: key, baseUrl: ai.baseUrl,
              model: typeof ai.model === "string" ? ai.model.trim() : "",
              freeOnly: typeof ai.freeOnly === "boolean" ? ai.freeOnly : ai.model?.endsWith?.(":free") === true,
            })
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
      freeOnly: s.ai.freeOnly === true,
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
      if (partial.ai.provider === "kilo" && partial.ai.allowCloudText !== true) {
        throw new Error("Confirm that this hosted free service may receive your prompt before saving.");
      }
      const model = (typeof partial.ai.model === "string" ? partial.ai.model.trim() : "") ||
        (current.ai.mode === "api" ? current.ai.model : "");
      next.ai = normalizeCloudAi({ ...partial.ai, model, useSavedKey: true }, current.ai);
    }
  }

  fs.mkdirSync(next.storageDir, { recursive: true });
  const pending = `${settingsFile}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(pending, JSON.stringify(next, null, 2) + "\n", {
      encoding: "utf-8",
      mode: 0o600,
      flag: "wx",
    });
    fs.renameSync(pending, settingsFile);
  } finally {
    fs.rmSync(pending, { force: true });
  }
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
