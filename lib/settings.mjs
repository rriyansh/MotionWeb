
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

export function loadSettings() {
  try {
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, "utf-8"));
      return {
        storageDir: expandPath(parsed.storageDir || DEFAULT_SETTINGS.storageDir),
        resolution: parsed.resolution === "1080p" ? "1080p" : "720p",
        defaultFps: [30, 60, 120].includes(Number(parsed.defaultFps))
          ? Number(parsed.defaultFps)
          : 120,
      };
    }
  } catch {
    // Fall back to defaults if settings.json is corrupted
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(partial) {
  const current = loadSettings();
  const next = {
    storageDir: partial.storageDir ? expandPath(partial.storageDir) : current.storageDir,
    resolution: partial.resolution === "1080p" ? "1080p" : partial.resolution === "720p" ? "720p" : current.resolution,
    defaultFps: [30, 60, 120].includes(Number(partial.defaultFps))
      ? Number(partial.defaultFps)
      : current.defaultFps,
  };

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
