import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));

test("editor starts on loopback and serves a template without API keys", { timeout: 15_000 }, async () => {
  const workbench = await mkdtemp(join(tmpdir(), "motionweb-test-"));
  try {
    for (const name of ["lib", "public", "server.mjs"]) {
      await cp(resolve(root, name), join(workbench, name), { recursive: true });
    }
    await symlink(resolve(root, "node_modules"), join(workbench, "node_modules"), "junction");

    const child = spawn(process.execPath, ["server.mjs"], {
      cwd: workbench,
      env: { PORT: "0" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const closed = once(child, "close");
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    try {
      const address = await new Promise((resolveAddress, rejectAddress) => {
        let stdout = "";
        child.stdout.setEncoding("utf8").on("data", (chunk) => {
          stdout += chunk;
          const match = stdout.match(/Motion Web running at (http:\/\/\S+) /);
          if (match) resolveAddress(new URL(match[1]));
        });
        child.once("error", rejectAddress);
        void closed.then(([code]) => rejectAddress(new Error("Server exited (" + code + "): " + stderr)), rejectAddress);
      });
      assert.equal(address.hostname, "127.0.0.1");
      assert.ok(Number(address.port) > 0);
      const response = await fetch(new URL("/api/state", address));
      assert.equal(response.status, 200);
      const state = await response.json();
      assert.ok(state.project.id);
      assert.ok(state.project.html.length > 0);
      assert.ok(state.templates.length > 0);
      assert.equal(state.settings.resolution, "720p");
      assert.equal(state.settings.defaultFps, 30);
      const editor = await fetch(address);
      assert.equal(editor.status, 200);
      assert.equal(editor.headers.get("x-powered-by"), null);
      assert.match(editor.headers.get("content-security-policy"), /frame-ancestors 'none'/);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const settingsUrl = new URL("/api/settings", address);
      const reject = await fetch(settingsUrl, {
        method: "POST",
        headers: { Origin: "https://example.invalid", "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(reject.status, 403);
      assert.equal(reject.headers.get("access-control-allow-origin"), null);
      const fromStudio = await fetch(settingsUrl, {
        method: "POST",
        headers: { Origin: address.origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
        body: JSON.stringify({ defaultFps: 120 }),
      });
      assert.equal(fromStudio.status, 200);
      assert.equal((await fromStudio.json()).settings.defaultFps, 120);
      assert.equal((await (await fetch(settingsUrl)).json()).settings.defaultFps, 120);
    } finally {
      child.kill();
      await closed;
    }
  } finally {
    await rm(workbench, { recursive: true, force: true });
  }
});
