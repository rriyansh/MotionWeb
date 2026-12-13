import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import {
  fetchCloudModels, fetchLocalOllamaModels, resolveEndpoint, streamCompletion, testAiConnection,
} from "../lib/providers.mjs";

test("discovery and real native Ollama chat use the same configured origin", async (t) => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({ url: req.url, method: req.method, auth: req.headers.authorization,
      body: raw ? JSON.parse(raw) : null });
    if (req.url === "/proxy/api/tags") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ models: [
        { name: "gemma3:270m" }, null, { name: "gemma3:270m" }, { model: "gemma3:1b" },
      ] }));
      return;
    }
    assert.equal(req.url, "/proxy/api/chat");
    res.setHeader("Content-Type", "application/x-ndjson");
    const bytes = Buffer.from(
      JSON.stringify({ message: { content: "Motion é" }, done: false }) + "\n" +
      JSON.stringify({ message: { content: "studio" }, done: true }),
    );
    const split = bytes.indexOf(0xc3) + 1;
    res.write(bytes.subarray(0, split));
    res.end(bytes.subarray(split));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });

  const original = process.env.LOCAL_OLLAMA_URL;
  process.env.LOCAL_OLLAMA_URL = `http://127.0.0.1:${server.address().port}/proxy/v1/`;
  t.after(() => {
    if (original === undefined) delete process.env.LOCAL_OLLAMA_URL;
    else process.env.LOCAL_OLLAMA_URL = original;
  });

  assert.deepEqual((await fetchLocalOllamaModels()).models.map(({ id }) => id), ["gemma3:1b", "gemma3:270m"]);
  const deltas = [];
  const result = await streamCompletion({
    aiConfig: { mode: "local", model: "gemma3:270m" },
    systemPrompt: "Keep it short.", messages: [{ role: "user", content: "Draft a title." }],
    temperature: 0, maxTokens: 22, onDelta: (chunk) => deltas.push(chunk),
  });
  assert.equal(result, "Motion éstudio");
  assert.deepEqual(deltas, ["Motion é", "studio"]);
  assert.deepEqual(requests, [
    { url: "/proxy/api/tags", method: "GET", auth: undefined, body: null },
    { url: "/proxy/api/tags", method: "GET", auth: undefined, body: null },
    { url: "/proxy/api/chat", method: "POST", auth: undefined,
      body: { model: "gemma3:270m", messages: [
        { role: "system", content: "Keep it short." }, { role: "user", content: "Draft a title." },
      ], stream: true, options: { temperature: 0, num_predict: 22 } } },
  ]);
});

test("NVIDIA catalog requires explicit credentials and stays on the NIM endpoint", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://integrate.api.nvidia.com/v1/models");
    assert.equal(options.headers.Authorization, "Bearer fixture-key");
    return Response.json({ data: [{ id: "owner/model" }] });
  });
  await assert.rejects(fetchCloudModels({ provider: "nvidia" }), /API key/);
  assert.equal(fetchMock.mock.callCount(), 0);
  const listing = await fetchCloudModels({ provider: "nvidia", apiKey: "fixture-key" });
  assert.equal(listing.models[0].id, "owner/model");
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("invalid, unfinished and empty streams are not reported as a successful model test", async (t) => {
  const replies = [
    new Response("", { status: 404 }),
    new Response("a malformed record\n"),
    new Response(JSON.stringify({ message: { content: "Partial" }, done: false })),
    new Response(JSON.stringify({ done: true })),
    new Response("data: [DONE]\n\n"),
  ];
  t.mock.method(globalThis, "fetch", async (url) => url.endsWith("/api/tags")
    ? Response.json({ models: [{ name: "gemma3:270m" }] }) : replies.shift());
  const ai = { mode: "local", model: "gemma3:270m", baseUrl: "http://127.0.0.1:11434" };
  for (const error of [/could not find/, /invalid streaming JSON/, /before generation completed/, /no text/]) {
    await assert.rejects(testAiConnection(ai), error);
  }
  await assert.rejects(testAiConnection({ mode: "api", provider: "nvidia", apiKey: "fixture-key",
    model: "owner/model" }), /without text/);
});

test("invalid local URL is rejected before a request is made", () => {
  for (const value of ["file:///tmp", "http://name:pass@127.0.0.1", "http://x?query=1"]) {
    assert.throws(() => resolveEndpoint("ollama", value), /LOCAL_OLLAMA_URL/);
  }
});
