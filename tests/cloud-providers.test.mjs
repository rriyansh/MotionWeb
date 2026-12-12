import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fetchCloudModels, prepareCloudConnection, streamCompletion, validateCloudModel,
} from "../lib/providers.mjs";

const fixtureKey = "fixture-key-never-send";
const context = {
  systemPrompt: "Fixture",
  messages: [{ role: "user", content: "Motion prompt." }],
  onDelta() {},
};

test("built-in provider calls go to fixed documented hosts with a credential and explicit model", async (t) => {
  const cases = [
    ["openrouter", "https://openrouter.ai/api/v1", "fixture/model:free"],
    ["groq", "https://api.groq.com/openai/v1", "fixture/model"],
    ["huggingface", "https://router.huggingface.co/v1", "fixture/model"],
    ["nvidia", "https://integrate.api.nvidia.com/v1", "fixture/model"],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-fixture"],
  ];
  let expected;
  const called = t.mock.method(globalThis, "fetch", async (url, options) => {
    const [provider, origin, model] = expected;
    assert.equal(options.redirect, "error");
    if (options.method === "POST") {
      assert.equal(String(url), `${origin}/chat/completions`);
      assert.equal(options.headers.Authorization, `Bearer ${fixtureKey}`);
      const body = JSON.parse(options.body);
      assert.equal(body.model, model);
      assert.equal(body.stream, true);
      assert.equal(body.messages[1].content, "Motion prompt.");
      if (provider === "groq") assert.equal(body.max_completion_tokens, 4096);
      return new Response('data: {"choices":[{"delta":{"content":"Fixture response"}}]}\n\ndata: [DONE]\n\n');
    }
    if (provider === "gemini") {
      assert.equal(String(url), "https://generativelanguage.googleapis.com/v1beta/models?pageSize=500");
      assert.equal(options.headers["x-goog-api-key"], fixtureKey);
      return Response.json({ models: [
        { name: `models/${model}`, supportedGenerationMethods: ["generateContent"] },
        { name: "models/foreign-embedding", supportedGenerationMethods: ["embedContent"] },
      ] });
    }
    assert.equal(String(url), `${origin}/models`);
    assert.equal(options.headers.Authorization, `Bearer ${fixtureKey}`);
    return Response.json({ data: [{ id: model }] });
  });

  for (const item of cases) {
    expected = item;
    const [provider, , model] = item;
    // A built-in provider must not honor a custom URL accidentally left in the UI.
    const input = { provider, apiKey: fixtureKey, baseUrl: "https://not-the-provider.invalid/v1",
      freeOnly: provider === "openrouter" };
    const result = await fetchCloudModels(input);
    assert.deepEqual(result.models, [{ id: model, name: model }]);
    const aiConfig = { ...input, mode: "api", model };
    assert.equal(await streamCompletion({ ...context, aiConfig }), "Fixture response");
  }
  assert.equal(called.mock.callCount(), 10);
});

test("Free-only mode filters the catalog and rejects paid or automatic model selection before fetch", async (t) => {
  const called = t.mock.method(globalThis, "fetch", async () => Response.json({ data: [
    { id: "fixture/paid" },
    { id: "fixture/not-chat:free", architecture: { output_modalities: ["image"] } },
    { id: "fixture/chat:free" }, { id: "fixture/chat:free" },
  ] }));
  const config = { mode: "api", provider: "openrouter", apiKey: fixtureKey, freeOnly: true };
  assert.deepEqual((await fetchCloudModels(config)).models.map((model) => model.id), ["fixture/chat:free"]);
  assert.equal((await fetchCloudModels({ ...config, freeOnly: false })).models.length, 2);
  for (const model of ["fixture/paid", "openrouter/free", "not-even-a-model-id:free"]) {
    await assert.rejects(streamCompletion({ ...context, aiConfig: { ...config, model } }), /free-only/i);
  }
  assert.equal(called.mock.callCount(), 2);
  assert.equal(validateCloudModel("openrouter", "fixture/paid", false), "fixture/paid");
});

test("saved credentials do not cross a provider, a custom origin, or a custom API path", () => {
  const saved = { mode: "api", provider: "custom", baseUrl: "https://api.example.test/v1", apiKey: fixtureKey };
  for (const input of [
    { provider: "groq" },
    { provider: "custom", baseUrl: "https://other.example.test/v1" },
    { provider: "custom", baseUrl: "https://api.example.test/v2" },
  ]) {
    assert.throws(() => prepareCloudConnection({ ...input, useSavedKey: true }, saved), /Enter an API key/);
  }
  const same = prepareCloudConnection({
    provider: "custom", baseUrl: "https://api.example.test/v1/", useSavedKey: true,
  }, saved);
  assert.equal(same.apiKey, fixtureKey);
  assert.equal(same.baseUrl, saved.baseUrl);
  for (const baseUrl of ["http://example.test/v1", "file:///tmp/v1", "https://name:pw@example.test/v1"]) {
    assert.throws(() => prepareCloudConnection({ provider: "custom", baseUrl, apiKey: fixtureKey }),
      /Custom API/);
  }
});

test("rate-limit, auth and billing errors surface without logging provider bodies or retrying", async (t) => {
  let status;
  const called = t.mock.method(globalThis, "fetch", async () => new Response(
    JSON.stringify({ error: { message: "SECRET-ECHO" } }), { status },
  ));
  const aiConfig = { mode: "api", provider: "groq", model: "example/model", apiKey: fixtureKey };
  for (status of [401, 402, 403, 429]) {
    await assert.rejects(streamCompletion({ ...context, aiConfig }), (error) =>
      error.status === status && !error.message.includes("SECRET-ECHO"));
  }
  assert.equal(called.mock.callCount(), 4);
});

test("anonymous Kilo only generates for currently listed zero-priced free IDs and never forwards credentials", async (t) => {
  const zero = { prompt: "0.000", completion: "0" };
  let hasEligible = true;
  const called = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.ok(!Object.hasOwn(options.headers, "Authorization"));
    if (options.method === "POST") {
      assert.equal(url, "https://ai-gateway.kilo.ai/api/v1/chat/completions");
      assert.equal(JSON.parse(options.body).model, "kilo-fixture/model:free");
      return new Response('data: {"choices":[{"delta":{"content":"First"}}]}\n\ndata: [DONE]\n\n');
    }
    assert.equal(url, "https://ai-gateway.kilo.ai/api/v1/models");
    return Response.json({ data: [
      ...(hasEligible ? [{ id: "kilo-fixture/model:free", pricing: zero }] : []),
      { id: "kilo-fixture/unsafe:free", pricing: { ...zero, completion: "0.00001" } },
      { id: "kilo-fixture/noprice:free" },
      { id: "kilo-auto/free", pricing: zero },
      { id: "kilo-fixture/image:free", pricing: zero, architecture: { output_modalities: ["image"] } },
    ] });
  });
  const saved = { mode: "api", provider: "groq", apiKey: fixtureKey };
  const listed = await fetchCloudModels({ provider: "kilo", useSavedKey: true, freeOnly: false }, saved);
  assert.equal(listed.freeOnly, true);
  assert.deepEqual(listed.models.map(({ id }) => id), ["kilo-fixture/model:free"]);
  const config = { mode: "api", provider: "kilo", model: "kilo-fixture/model:free" };
  assert.equal(await streamCompletion({ ...context, aiConfig: config }), "First");
  await assert.rejects(streamCompletion({ ...context, aiConfig: { ...config, model: "kilo-auto/free" } }),
    /exact model ID/);
  await assert.rejects(streamCompletion({ ...context, aiConfig: { ...config, apiKey: fixtureKey } }),
    /never accepts/);
  await assert.rejects(streamCompletion({ ...context, aiConfig: config,
    messages: [{ role: "user", content: "Do not send", images: [{ mimeType: "image/png" }] }],
  }), /handles text only/);
  hasEligible = false;
  await assert.rejects(streamCompletion({ ...context, aiConfig: config }), /does not currently list/);
  assert.equal(called.mock.callCount(), 4);
});
