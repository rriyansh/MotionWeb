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
