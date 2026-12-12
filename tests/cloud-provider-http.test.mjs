import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm, stat, symlink } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));

test("provider switcher protects persisted credentials through real HTTP routes", { timeout: 20_000 }, async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), "motionweb-providers-"));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  for (const name of ["lib", "public", "server.mjs"]) {
    await cp(resolve(root, name), join(sandbox, name), { recursive: true });
  }
  await symlink(resolve(root, "node_modules"), join(sandbox, "node_modules"), "junction");

  const requests = [];
  let holdNext = false;
  const openStreams = new EventTarget();
  const backend = createServer(async (req, res) => {
    let payload = "";
    for await (const piece of req) payload += piece;
    requests.push([req.url, req.headers.authorization, payload ? JSON.parse(payload) : null]);
    if (req.url === "/v1/models") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ data: [{ id: "test/model" }] }));
    } else if (holdNext) {
      holdNext = false;
      res.setHeader("Content-Type", "text/event-stream");
      res.flushHeaders();
      openStreams.dispatchEvent(new Event("held"));
      res.on("close", () => openStreams.dispatchEvent(new Event("closed")));
    } else {
      res.setHeader("Content-Type", "text/event-stream");
      res.end('data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n');
    }
  });
  backend.listen(0, "127.0.0.1");
  await once(backend, "listening");
  t.after(() => {
    backend.closeAllConnections();
    return new Promise((done) => backend.close(done));
  });
  const fixtureApi = `http://127.0.0.1:${backend.address().port}/v1`;
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: sandbox,
    env: { PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(server, "close");
  t.after(async () => { server.kill(); await closed; });
  const web = await new Promise((done, fail) => {
    let stdout = "";
    let stderr = "";
    server.stdout.setEncoding("utf8").on("data", (part) => {
      stdout += part;
      const address = stdout.match(/Motion Web running at (http:\/\/\S+) /)?.[1];
      if (address) done(address);
    });
    server.stderr.setEncoding("utf8").on("data", (part) => { stderr += part; });
    server.once("error", fail);
    closed.then(([code]) => fail(new Error(`Server exited (${code}): ${stderr}`)), fail);
  });

  const post = async (pathname, data) => {
    const response = await fetch(new URL(pathname, web), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      signal: AbortSignal.timeout(3000),
    });
    return [response.status, await response.json()];
  };
  const fixtureKey = "scope-fixture-not-a-real-secret";
  const configure = "/api/ai/config";
  const catalog = "/api/ai/models/cloud";
  const [configured, result] = await post(configure, {
    mode: "api", provider: "custom", baseUrl: fixtureApi, model: "test/model", apiKey: fixtureKey,
  });
  assert.equal(configured, 200);
  assert.equal(result.settings.ai.maskedKey, "••••••••");
  assert.doesNotMatch(JSON.stringify(result), /scope-fixture/);
  if (process.platform !== "win32") {
    assert.equal((await stat(join(sandbox, "settings.json"))).mode & 0o777, 0o600);
  }
  assert.equal((await post(catalog, { provider: "custom", baseUrl: fixtureApi + "/", useSavedKey: true }))[0], 200);
  assert.equal((await post(catalog, { provider: "custom", baseUrl: fixtureApi + "/other", useSavedKey: true }))[0], 400);
  assert.equal((await post(catalog, { provider: "groq", useSavedKey: true }))[0], 400);
  assert.equal((await post(configure, { mode: "api", provider: "groq", model: "test/model" }))[0], 400);
  assert.equal((await post(configure, { mode: "api", provider: "openrouter", model: "test/model", apiKey: fixtureKey,
    freeOnly: true }))[0], 400);
  assert.equal((await post("/api/ai/test", {}))[1].reply, "OK");
  assert.deepEqual(requests.map(([url]) => url), ["/v1/models", "/v1/chat/completions"]);
  assert.ok(requests.every(([, auth]) => auth === `Bearer ${fixtureKey}`));
  assert.equal(requests.at(-1)[2].model, "test/model");

  const held = once(openStreams, "held");
  const closedStream = once(openStreams, "closed");
  holdNext = true;
  const cancel = new AbortController();
  const generate = (data, signal = AbortSignal.timeout(3000)) => fetch(new URL("/api/chat/stream", web), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal,
  });
  const running = await generate({ message: "Hi" }, cancel.signal);
  assert.equal(running.status, 200);
  assert.equal(running.headers.get("cache-control"), "no-store");
  await held;
  const overlap = await generate({ message: "/script Overlap must not start" });
  assert.equal(overlap.status, 429);
  assert.equal(overlap.headers.get("retry-after"), "1");
  cancel.abort();
  await closedStream;
  const recovered = await generate({ message: "/script Released after cancel" });
  assert.match(await recovered.text(), /Released after cancel/);

  const kilo = { mode: "api", provider: "kilo", model: "test/model:free" };
  assert.equal((await post(configure, kilo))[0], 400);
  assert.equal((await post(configure, { ...kilo, allowCloudText: true, apiKey: fixtureKey }))[0], 400);
  const [kiloStatus, kiloSaved] = await post(configure, { ...kilo, allowCloudText: true });
  assert.equal(kiloStatus, 200);
  assert.equal(kiloSaved.settings.ai.mode, "api");
  assert.equal(kiloSaved.settings.ai.provider, "kilo");
  assert.equal(kiloSaved.settings.ai.hasApiKey, false);
  assert.equal(kiloSaved.settings.ai.freeOnly, true);
  const deniedReference = await post("/api/chat/stream", {
    message: "Fixture", reference: { dataUrl: "data:video/mock;base64,AA==" }, allowCloudReference: true,
  });
  assert.equal(deniedReference[0], 400);
  assert.equal(requests.length, 3);
});
