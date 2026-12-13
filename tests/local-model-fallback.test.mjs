import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { streamChat } from "../lib/ai.mjs";

const selected = "qwen2.5-coder:3b";
const existing = { html: "<main>Original scene</main>", css: "main { color: #fff; }" };
const prompt = 'Create a kinetic "Local Draft"';

async function fixture(t, { models, chatStatus = 200 }) {
  const calls = [];
  const server = createServer(async (req, res) => {
    if (req.url === "/api/tags" && req.method === "GET") {
      calls.push("catalog");
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ models }));
      return;
    }
    if (req.url !== "/api/chat" || req.method !== "POST") {
      res.writeHead(404).end();
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push(JSON.parse(body).model);
    if (chatStatus !== 200) {
      res.writeHead(chatStatus).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.end(JSON.stringify({ message: { content: "Hello from local inference." }, done: true }) + "\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const close = () => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  t.after(close);
  return { baseUrl, calls, close };
}

async function request(baseUrl, { message = prompt, project = existing, signal } = {}) {
  const events = [];
  const result = await streamChat({
    message, project, signal, aiConfig: { mode: "local", model: selected, baseUrl },
    config: { aspectRatio: "16:9", width: 1280, height: 720, duration: 6, fps: 30 },
    onEvent: (event) => events.push(event),
  });
  return { result, events };
}

test("missing selected local model prefers installed coding model and notifies chat", async (t) => {
  const ollama = await fixture(t, { models: [
    { name: "qwen3-coder:cloud", remote_host: "https://ollama.com" },
    { name: "alphabet:latest" },
    { name: "llama3:instruct" },
    { name: "deepseek-coder:1.3b" },
  ] });
  const { result, events } = await request(ollama.baseUrl, { message: "hello" });
  assert.deepEqual(ollama.calls, ["catalog", "deepseek-coder:1.3b"]);
  assert.equal(result.codeUpdated, false);
  assert.match(result.reply, /Using installed Ollama model: deepseek-coder:1.3b/);
  assert.match(result.reply, /Hello from local inference/);
  assert.ok(events.some((event) => event.type === "status" && /deepseek-coder:1.3b/.test(event.label)));
});

test("empty or non-chat-only local catalog yields a draft without a model call", async (t) => {
  for (const models of [[], [{ name: "nomic-embed-text:latest" }, { name: "llama:cloud" }]]) {
    const ollama = await fixture(t, { models });
    const { result } = await request(ollama.baseUrl);
    assert.deepEqual(ollama.calls, ["catalog"]);
    assert.equal(result.codeUpdated, true);
    assert.match(result.html, /Local Draft/);
    assert.match(result.reply, /Studio Draft/);
  }
});

test("a model removed after discovery or unreachable Ollama falls back locally", async (t) => {
  const ollama = await fixture(t, { models: [{ name: selected }], chatStatus: 404 });
  assert.equal((await request(ollama.baseUrl)).result.codeUpdated, true);
  assert.deepEqual(ollama.calls, ["catalog", selected]);

  await ollama.close();
  const offline = (await request(ollama.baseUrl)).result;
  assert.equal(offline.codeUpdated, true);
  assert.match(offline.reply, /without a model or API key/);
  const edit = (await request(ollama.baseUrl, { message: "Change the title to Green" })).result;
  assert.equal(edit.codeUpdated, false);
  assert.equal(edit.html, existing.html);
  assert.match(edit.reply, /current scene is unchanged/);
});

test("cancelled local discovery does not commit an offline draft", async (t) => {
  const ollama = await fixture(t, { models: [] });
  const reason = new Error("cancelled by user");
  await assert.rejects(request(ollama.baseUrl, { signal: AbortSignal.abort(reason) }), reason);
  assert.deepEqual(ollama.calls, []);
});
