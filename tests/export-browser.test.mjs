import assert from "node:assert/strict";
import { test } from "node:test";
import { launchExportBrowser } from "../lib/export-browser.mjs";

const absent = new Error("browserType.launch: Executable doesn't exist at /missing");
const distribution = new Error("browserType.launch: Chromium distribution 'chrome' is not found at /missing");
const system = { executablePath: "", platform: "linux", env: {}, exists: () => false };
const browser = Symbol("browser");
const id = ({ channel, executablePath }) => channel || executablePath || "default";

test("prefers Playwright Chromium without touching system browsers", async () => {
  const calls = [];
  assert.equal(await launchExportBrowser({ ...system, launch: async (options) => {
    calls.push(id(options)); return browser;
  } }), browser);
  assert.deepEqual(calls, ["default"]);
});

test("tries Chrome and then Edge when Playwright Chromium is missing", async () => {
  const calls = [];
  assert.equal(await launchExportBrowser({ ...system, launch: async (options) => {
    calls.push(id(options));
    if (!options.channel) throw absent;
    if (options.channel === "chrome") throw distribution;
    return browser;
  } }), browser);
  assert.deepEqual(calls, ["default", "chrome", "msedge"]);
});

test("finds a browser through an absolute PATH entry after standard channels", async () => {
  const calls = [], lookups = [];
  const local = "/custom/bin/google-chrome";
  assert.equal(await launchExportBrowser({
    ...system, env: { PATH: ".:relative:/custom/bin" },
    exists: (candidate) => { lookups.push(candidate); return candidate === local; },
    launch: async (options) => {
      calls.push(id(options));
      if (options.executablePath === local) return browser;
      throw options.channel ? distribution : absent;
    },
  }), browser);
  assert.deepEqual(calls, ["default", "chrome", "msedge", local]);
  assert.equal(lookups.some((candidate) => !candidate.startsWith("/")), false);
});

test("discovers standard Windows and macOS candidates", async () => {
  for (const config of [
    { expected: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      platform: "win32", env: { ProgramFiles: "C:\\Program Files" } },
    { expected: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", platform: "darwin" },
  ]) {
    assert.equal(await launchExportBrowser({ ...system, ...config,
      exists: (candidate) => candidate === config.expected,
      launch: async (options) => {
        if (options.executablePath === config.expected) return browser;
        throw absent;
      },
    }), browser);
  }
});

test("a missing override gets its own help and isn't silently ignored", async () => {
  const calls = [];
  await assert.rejects(launchExportBrowser({ ...system, executablePath: "/requested",
    launch: async (options) => { calls.push(id(options)); throw absent; },
  }), /Fix MOTIONWEB_CHROMIUM_EXECUTABLE/);
  assert.deepEqual(calls, ["/requested"]);
});

test("missing browsers suggest a manual check; genuine launch failures aren't masked", async () => {
  await assert.rejects(launchExportBrowser({ ...system,
    launch: async () => { throw absent; },
  }), /npm run setup:browser:check/);
  const crashed = new Error("browser process missing system libraries");
  const calls = [];
  await assert.rejects(launchExportBrowser({ ...system,
    launch: async (options) => { calls.push(id(options)); throw crashed; },
  }), (error) => error === crashed);
  assert.deepEqual(calls, ["default"]);
});

test("aborting between default and system launch prevents further attempts", async () => {
  const controller = new AbortController();
  const calls = [];
  await assert.rejects(launchExportBrowser({ ...system, signal: controller.signal,
    launch: async (options) => { calls.push(id(options)); controller.abort(); throw absent; },
  }), { name: "AbortError" });
  assert.deepEqual(calls, ["default"]);
});

test("an installed but unusable browser still returns actionable setup help", async () => {
  const broken = new Error("system browser wrapper cannot start its binary");
  await assert.rejects(launchExportBrowser({ ...system,
    launch: async ({ channel }) => { throw channel === "chrome" ? broken : absent; },
  }), error => error.cause === broken && /setup:browser:check/.test(error.message));
});
