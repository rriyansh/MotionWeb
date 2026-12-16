import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const [baseline, pairCount = "5"] = process.argv.slice(2);
const pairs = Number(pairCount);
if (!baseline || !Number.isInteger(pairs) || pairs < 1 || pairs > 30) {
  console.error("Usage: node scripts/bench-workbench-startup.mjs BASELINE_CHECKOUT [PAIRS=5]");
  process.exit(2);
}

async function startWorkbench(source, work, children) {
  for (const name of ["lib", "public", "server.mjs"]) {
    await cp(join(source, name), join(work, name), { recursive: true });
  }
  await symlink(join(root, "node_modules"), join(work, "node_modules"), "junction");
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: work, env: { PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
  });
  children.push(child);
  return await new Promise((resolveAddress, reject) => {
    let stdout = "";
    const timer = setTimeout(() => reject(new Error("Workbench did not start.")), 15_000);
    const done = (error, address) => {
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.stdout.resume();
      child.off("error", onError);
      child.off("exit", onExit);
      if (error) reject(error);
      else resolveAddress(address);
    };
    const onError = error => done(error);
    const onExit = code => done(new Error(`Workbench exited before ready (${code}).`));
    const onData = chunk => {
      stdout += chunk;
      const match = stdout.match(/Motion Web running at (http:\/\/\S+) /);
      if (match) done(null, match[1]);
    };
    child.once("error", onError);
    child.once("exit", onExit);
    child.stdout.on("data", onData);
  });
}

async function populate(address) {
  const state = await fetch(new URL("/api/state", address));
  if (!state.ok) throw new Error("Could not read the starter snapshot.");
  const { project } = await state.json();
  const extra = Array.from({ length: 512 }, (_, index) =>
    createHash("sha256").update(String(index)).digest("base64")).join("");
  const saved = await fetch(new URL("/api/code", address), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId: project.id, revision: project.revision, html: `${project.html}<!-- ${extra} -->`,
    }),
  });
  if (!saved.ok) throw new Error("Could not prepare the larger scene.");
}

async function sample(browser, address) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // A first preview-clock message confirms the sandbox bridge has started.
    // Record the event, then independently assert the real preview heading is visible.
    await page.addInitScript(() => {
      if (window !== window.top) return;
      window.addEventListener("message", event => {
        if (window.workbenchReadyMs !== undefined || event.data?.type !== "mw_time") return;
        const frame = document.querySelector("#previewFrame");
        const title = document.querySelector("#quickTitle");
        if (event.source === frame?.contentWindow && title?.value === "Precision in Motion."
            && !title.disabled && !title.readOnly && !document.querySelector("#quickStarter")?.hidden) {
          window.workbenchReadyMs = performance.now();
        }
      });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000,
    });
    await page.goto(address, { waitUntil: "commit", timeout: 20_000 });
    await page.waitForFunction(() => Number.isFinite(window.workbenchReadyMs), null, { timeout: 20_000 });
    await page.frameLocator("#previewFrame").getByRole("heading", { name: "Precision in Motion.", exact: true })
      .waitFor({ state: "visible", timeout: 10_000 });
    if (errors.length) throw new Error(errors.join("\n"));
    return await page.evaluate(() => ({
      readyMs: Math.round(window.workbenchReadyMs),
      resources: [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")]
        .map(entry => ({
          path: new URL(entry.name).pathname, encodedBytes: entry.encodedBodySize,
          endMs: Math.round(entry.responseEnd),
        }))
        .filter(entry => ["/", "/api/state", "/layout-geometry.mjs", "/timeline.mjs"].includes(entry.path)),
    }));
  } finally {
    await context.close();
  }
}

const temporary = await mkdtemp(join(tmpdir(), "motionweb-startup-bench-"));
const children = [];
let browser;
try {
  const urls = Object.fromEntries(await Promise.all(
    [["baseline", resolve(baseline)], ["candidate", root]].map(async ([key, source]) =>
      [key, await startWorkbench(source, join(temporary, key), children)]),
  ));
  browser = await chromium.launch({ executablePath: process.env.MOTIONWEB_TEST_CHROMIUM || undefined });
  for (const fixture of ["starter", "larger-scene"]) {
    if (fixture === "larger-scene") await Promise.all(Object.values(urls).map(populate));
    for (let i = 0; i < pairs; i++) {
      const order = i % 2 === 0 ? ["baseline", "candidate"] : ["candidate", "baseline"];
      for (const key of order) {
        console.log(JSON.stringify({ fixture, pair: i + 1, version: key, ...await sample(browser, urls[key]) }));
      }
    }
  }
} finally {
  await browser?.close();
  await Promise.all(children.map(child => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit");
    child.kill();
    return exited;
  }));
  await rm(temporary, { recursive: true, force: true });
}
