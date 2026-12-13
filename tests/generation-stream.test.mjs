import assert from "node:assert/strict";
import { test } from "node:test";
import { streamChat } from "../lib/ai.mjs";

test("fast model chunks produce bounded editor snapshots and do not share an unrelated existing scene", async (t) => {
  const html = "<main>" + "example ".repeat(480) + "</main>";
  const css = ".sample { margin: 0; }";
  const script = `<html_code>${html}</html_code><css_code>${css}</css_code><reply>Done</reply>`;
  const parts = script.match(/.{1,8}/g);
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://integrate.api.nvidia.com/v1/chat/completions");
    const { messages } = JSON.parse(options.body);
    assert.equal(messages.length, 2);
    assert.doesNotMatch(messages[1].content, /previous scene|private history/i);
    assert.match(messages[1].content, /USER REQUEST:\nCreate a brand new video/);
    assert.match(messages[1].content, /OPTIONAL STUDIO DIRECTION.*\nOriginal editable direction with an exact timing cue/);
    return new Response(parts.map((content) =>
      `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join("") + "data: [DONE]\n\n");
  });
  const events = [];
  const result = await streamChat({
    message: "Create a brand new video", project: {
      html: "<main>previous scene</main>", css: "main { color: grey; }",
      history: [{ role: "user", content: "private history" }],
    },
    studioBrief: "Original editable direction with an exact timing cue",
    aiConfig: { provider: "nvidia", mode: "api", apiKey: "fixture", model: "nvidia/test-model" },
    config: { aspectRatio: "16:9", width: 1280, height: 720, duration: 12, fps: 60 },
    onEvent: (event) => events.push(event),
  });
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(result.html, html);
  assert.equal(result.css, css);
  assert.equal(result.reply, "Done");
  assert.ok(parts.length > 450);
  assert.ok(events.filter(({ type }) => type === "html" || type === "css").length < 15);
  assert.equal(events.filter(({ type }) => type === "html").at(-1).content, html);
});

const config = { aspectRatio: "9:16", width: 720, height: 1280, duration: 12, fps: 60 };
const aiConfig = { mode: "api", provider: "nvidia", apiKey: "fixture", model: "nvidia/test-model" };
const project = { html: "<main>Keep me</main>", css: "main { color: white; }" };
const sceneHtml = '<main class="hero">From API to MCP</main>';
const fixedCss = '@keyframes rise { from { transform: translateY(20px); } to { transform: translateY(0); } } .hero { animation: rise 12s both; }';
function providerReply(content, finishReason = "stop") {
  return new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finishReason }] })}\n\ndata: [DONE]\n\n`
  );
}

test("repairs generated CSS cut off inside a keyframe without publishing the partial scene", async t => {
  const partial = '@keyframes rise { 100% { opacity';
  const mock = t.mock.method(globalThis, "fetch", async (_url, options) => {
    const payload = JSON.parse(options.body);
    assert.ok(payload.max_tokens >= 8192);
    if (payload.messages[0].content.startsWith("Output ONLY")) {
      assert.match(payload.messages[1].content, /class="hero"/);
      return providerReply(`<css_code>${fixedCss}</css_code>`);
    }
    return providerReply(`<html_code>${sceneHtml}</html_code><css_code>${partial}`, "length");
  });
  const events = [];
  const result = await streamChat({ message: "Create a motion graphic from API to MCP", config, aiConfig, project, onEvent: x => events.push(x) });
  assert.equal(mock.mock.callCount(), 2);
  assert.equal(result.css, fixedCss);
  assert.equal(result.html, sceneHtml);
  assert.equal(events.filter(x => x.type === "css").length, 1);
  assert.doesNotMatch(JSON.stringify(events), /100% \{ opacity/);
});

test("rejects static or still-incomplete repairs, leaving persisted scene intact", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (_url, options) =>
    JSON.parse(options.body).messages[0].content.startsWith("Output ONLY")
      ? providerReply("<css_code>@keyframes broken { 100% { opacity</css_code>")
      : providerReply(`<html_code>${sceneHtml}</html_code><css_code>.hero {color: white;}</css_code>`));
  const events = [];
  await assert.rejects(streamChat({
    message: "Create an animated motion graphic",
    config, aiConfig, project, onEvent: x => events.push(x),
  }), /Previous scene kept/);
  assert.equal(mock.mock.callCount(), 2);
  assert.equal(events.some(x => x.type === "html" || x.type === "css"), false);
  assert.match(project.html, /Keep me/);
});

test("never reuses the previous stylesheet for a new cutoff scene", async t => {
  t.mock.method(globalThis, "fetch", async () => providerReply("<html_code><main>cutoff", "length"));
  await assert.rejects(streamChat({
    message: "Create a brand new animation",
    config, aiConfig, project, onEvent: () => {},
  }), /Previous scene kept/);
});

test("streams and preserves a complete 3,000-line scene with a larger configured budget", async t => {
  const html = '<main class="hero">' + '\n<span>Word</span>'.repeat(2998) + '\n</main>';
  const full = `<html_code>${html}</html_code><css_code>${fixedCss}</css_code>`;
  const parts = full.match(/[\s\S]{1,1024}/g);
  const mock = t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.ok(JSON.parse(options.body).max_tokens >= 8192);
    return new Response(parts.map(content =>
      `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join("") + "data: [DONE]\n\n");
  });
  const result = await streamChat({ message: "Create a new motion graphic with kinetic typing", config, aiConfig, project, onEvent: () => {} });
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(result.html.split("\n").length, 3000);
  assert.equal(result.html, html);
  assert.equal(result.css, fixedCss);
});
