import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

function installedPaths(platform, env, home) {
  if (platform === "darwin") {
    const apps = ["Google Chrome.app/Contents/MacOS/Google Chrome",
      "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "Chromium.app/Contents/MacOS/Chromium"];
    return ["/Applications", path.join(home, "Applications")].flatMap((root) =>
      apps.map((app) => path.join(root, app)));
  }
  if (platform === "win32") {
    const apps = ["Google/Chrome/Application/chrome.exe",
      "Microsoft/Edge/Application/msedge.exe",
      "Chromium/Application/chrome.exe"];
    return [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA]
      .filter(Boolean).flatMap((root) => apps.map((app) => path.win32.join(root, app)));
  }
  if (platform === "linux") {
    return ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome",
      "/opt/google/chrome/chrome", "/usr/bin/microsoft-edge-stable", "/usr/bin/microsoft-edge",
      "/opt/microsoft/msedge/msedge", "/usr/bin/chromium", "/usr/bin/chromium-browser",
      "/snap/bin/chromium"];
  }
  return [];
}

function pathCandidates(platform, env) {
  const windows = platform === "win32";
  const basename = windows
    ? ["chrome.exe", "msedge.exe", "chromium.exe"]
    : ["google-chrome", "google-chrome-stable", "microsoft-edge", "microsoft-edge-stable",
      "chromium", "chromium-browser"];
  const flavor = windows ? path.win32 : path.posix;
  const directories = (env.PATH ?? env.Path ?? "").split(flavor.delimiter);
  // Ignore relative PATH entries so an executable in the project cannot become
  // a browser merely because PATH contains an empty entry or ".".
  return directories.filter((dir) => flavor.isAbsolute(dir))
    .flatMap((dir) => basename.map((name) => flavor.join(dir, name)));
}

function missingExecutable(error) {
  return /executable doesn't exist at\b|distribution .* is not found at\b|failed to launch[^\n]*\bENOENT\b/i.test(error?.message ?? "");
}

export async function launchExportBrowser({
  executablePath = process.env.MOTIONWEB_CHROMIUM_EXECUTABLE || undefined,
  signal,
  launch = (options) => chromium.launch(options),
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
  exists = existsSync,
} = {}) {
  const options = {
    headless: true,
    args: ["--disable-dev-shm-usage", "--font-render-hinting=none"],
  };
  signal?.throwIfAborted();
  let missing;
  try {
    return await launch(executablePath ? { ...options, executablePath } : options);
  } catch (error) {
    signal?.throwIfAborted();
    if (!missingExecutable(error)) throw error;
    if (executablePath) {
      throw new Error("Chromium is missing. Fix MOTIONWEB_CHROMIUM_EXECUTABLE and restart MotionWeb, or unset it to use automatic browser discovery.", { cause: error });
    }
    missing = error;
  }

  let launchFailure;
  const candidates = [{ channel: "chrome" }, { channel: "msedge" },
    ...[...new Set([...installedPaths(platform, env, home), ...pathCandidates(platform, env)])]
      .filter((candidate) => exists(candidate))
      .map((candidate) => ({ executablePath: candidate }))];
  for (const candidate of candidates) {
    signal?.throwIfAborted();
    try {
      return await launch({ ...options, ...candidate });
    } catch (error) {
      signal?.throwIfAborted();
      if (!missingExecutable(error)) launchFailure ??= error;
    }
  }
  if (launchFailure) {
    throw new Error("A system Chromium browser was found but could not start. Run npm run setup:browser to install Playwright Chromium, then npm run setup:browser:check to verify it.", { cause: launchFailure });
  }
  throw new Error("Chromium is missing. Run npm run setup:browser, or install Google Chrome or Microsoft Edge and retry. Use npm run setup:browser:check to confirm browser availability.", { cause: missing });
}
