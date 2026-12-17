import assert from "node:assert/strict";
import { test } from "node:test";
import { createReasoningFilter, sceneReasoningOptions } from "../lib/reasoning-stream.mjs";
import { streamCompletion } from "../lib/providers.mjs";
import { streamChat } from "../lib/ai.mjs";

const model = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning";
const config = { aspectRatio: "16:9", width: 1280, height: 720, duration: 12, fps: 30 };
const project = { html: "<main>Previous scene</main>", css: "main { color: white; }" };
const sceneHtml = '<main class="hero"><span>&lt;think&gt;</span>API Bridge</main>';
const sceneCss = '@keyframes rise { from { opacity: 0; } to { opacity: 1; } } .hero { animation: rise 1s both; }';
function events(records) {
  const encoded = new TextEncoder().encode(records.map((x) => `data: ${JSON.stringify(x)}\r\n\r\n`).join("") + "data: [DONE]\r\n\r\n");
  return new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < encoded.length; i += 11) controller.enqueue(encoded.slice(i, i + 11));
      controller.close();
    },
  }));
}

test("reasoning filter is incremental and ignores split and incomplete thinking", () => {
  const output = [];
  const filter = createReasoningFilter(text => output.push(text));
  filter.push("Hello <Th");
  assert.deepEqual(output, ["Hello "]);
  filter.push("InK>secret <think>inner</think> more");
  assert.deepEqual(output, ["Hello "]);
  filter.push("</thi");
  filter.push("nk>world <think>never expose");
  filter.finish();
  assert.equal(output.join(""), "Hello world ");
});

test("ASCII marker matching preserves offsets after mixed-language text", () => {
  let out = "";
  const filter = createReasoningFilter(x => out += x);
  filter.push("İstanbul 🇹🇷 <Th");
  filter.push("InK>hidden</THINK>Merhaba!");
  filter.finish();
  assert.equal(out, "İstanbul 🇹🇷 Merhaba!");
});

test("think literals in escaped text and fenced or protocol code remain unchanged", () => {
  const source = "Use &lt;think&gt; or \\<think>\n```css\na::before {content:'<think>literal</think>'}\n```\n<css_code>a::after {content:'<think>'}</css_code>";
  let out = "";
  const filter = createReasoningFilter(x => out += x);
  for (const ch of source) filter.push(ch);
  filter.finish();
  assert.equal(out, source);
});

test("scene controls are scoped to providers that document them", () => {
  assert.deepEqual(sceneReasoningOptions("nvidia", model, 16384), { reasoning_budget: 1024 });
  assert.deepEqual(sceneReasoningOptions("nvidia", model, 2048), { reasoning_budget: 256 });
  assert.deepEqual(sceneReasoningOptions("openrouter", model + ":free", 16384), {
    reasoning: { enabled: false, exclude: true },
  });
  for (const provider of ["kilo", "custom", "groq", "gemini"]) {
    assert.deepEqual(sceneReasoningOptions(provider, model + ":free", 8192), {});
  }
  assert.deepEqual(sceneReasoningOptions("nvidia", "nvidia/other-model", 16384), {});
});

test("SSE hides reasoning fields and restores plain streaming chat", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url, opts) => {
    const req = JSON.parse(opts.body);
    assert.equal(req.reasoning_budget, undefined, "scene-only control");
    return events([
      { choices: [{ delta: { reasoning_content: "private planning" } }] },
      ...["<th","ink>secret</think"," >should remain hidden"].map(content => ({ choices: [{ delta: { content } }] })),
      { choices: [{ delta: { content: "</think>Hello!" }, finish_reason: "stop" }] },
    ]);
  });
  const chunks = [];
  const out = await streamCompletion({
    aiConfig: { provider: "nvidia", mode: "api", apiKey: "fixture", model },
    systemPrompt: "Reply", messages: [{ role: "user", content: "Hello" }],
    maxTokens: 1024, onDelta: chunk => chunks.push(chunk),
  });
  assert.equal(out, "Hello!");
  assert.equal(chunks.join(""), "Hello!");
});

test("reasoning-only finish at length retries once with a valid compact scene; no trace escapes", async (t) => {
  const brief = "Create a new animated technology motion graphic from API to MCP";
  let attempts = 0;
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    const req = JSON.parse(opts.body);
    assert.deepEqual(req.reasoning, { enabled: false, exclude: true });
    assert.equal(req.model, model + ":free");
    assert.ok(req.max_tokens >= 8192);
    assert.match(req.messages.at(-1).content, /Create a new animated technology/);
    if (++attempts === 1) return events([
      { choices: [{ delta: { content: "<thi" } }] },
      { choices: [{ delta: { content: "nk><analysis>secret</analysis><html_code>fake" }, finish_reason: "length" }] },
    ]);
    assert.match(req.messages[0].content, /complete, compact/);
    assert.doesNotMatch(req.messages.at(-1).content, /secret|Previous scene/);
    return events([{ choices: [{ delta: { content: `<html_code>${sceneHtml}</html_code><css_code>${sceneCss}</css_code>` }, finish_reason: "stop" }] }]);
  });
  const result = await streamChat({ message: brief, project, config,
    aiConfig: { provider: "openrouter", mode: "api", apiKey: "fixture", model: model + ":free" },
    onEvent: event => seen.push(event),
  });
  assert.equal(attempts, 2);
  assert.equal(result.html, sceneHtml);
  assert.equal(result.css, sceneCss);
  assert.doesNotMatch(JSON.stringify(seen), /secret|fake/);
  assert.equal(seen.filter(event => event.type === "html").length, 1);
});

test("known finish budget with incomplete retry leaves the previous scene intact", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (_url, opts) => {
    const req = JSON.parse(opts.body);
    assert.equal(req.reasoning_budget, Math.min(1024, Math.floor(req.max_tokens / 8)));
    return events([{ choices: [{ delta: { content: "<think>no answer</think>" } }], usage: { completion_tokens: req.max_tokens } }]);
  });
  const seen = [];
  await assert.rejects(streamChat({
    message: "Create a new animation",
    config, project,
    aiConfig: { provider: "nvidia", mode: "api", apiKey: "fixture", model },
    onEvent: x => seen.push(x),
  }), /Previous scene kept/);
  assert.equal(mock.mock.callCount(), 2);
  assert.ok(seen.every(x => x.type !== "html" && x.type !== "css"));
  assert.equal(project.html, "<main>Previous scene</main>");
});

test("a cloud edit cut off at the token cap retries once and keeps the untouched HTML", async (t) => {
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async (_url, opts) => {
    const req = JSON.parse(opts.body);
    assert.match(req.messages.at(-1).content, /CURRENT HTML/);
    assert.match(req.messages.at(-1).content, /Previous scene/);
    if (++attempts === 1) return events([{ choices: [{ delta: { content: "<css_code>main { color:" }, finish_reason: "length" }] }]);
    assert.match(req.messages[0].content, /only the requested edit/);
    return events([{ choices: [{ delta: { content: "<css_code>main { color: red; }</css_code>" }, finish_reason: "stop" }] }]);
  });
  const result = await streamChat({
    message: "Change only the title color to red",
    config, project,
    aiConfig: { provider: "nvidia", mode: "api", apiKey: "fixture", model },
    onEvent: () => {},
  });
  assert.equal(attempts, 2);
  assert.equal(result.html, project.html);
  assert.equal(result.css, "main { color: red; }");
});
