import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLayoutDirection } from "../public/layout-director.mjs";
import { buildFrontierMotionPrompt, buildLocalMotionPrompt, buildMotionRepairPrompt } from "../lib/prompts.mjs";
import { createStudioBrief } from "../public/studio-brief.mjs";
import { streamChat } from "../lib/ai.mjs";

const config = { aspectRatio: "9:16", width: 720, height: 1280, fps: 30, duration: 2 };

test("prompt and editable direction share format-aware device, layout, glass and timing rules", () => {
  for (const ratio of ["16:9", "9:16", "1:1"]) {
    const opts = { ...config, aspectRatio: ratio };
    const full = buildLayoutDirection(ratio, opts);
    const brief = createStudioBrief({ ...opts, ratio, message: "Create a product release video" });
    assert.match(full, /\[data-motion-safe\].*\[data-motion-decoration\]/);
    assert.match(full, /object-fit:contain/);
    assert.match(full, /data-motion-collision="content" to sibling/);
    assert.match(full, /Never use a wrapper and its child as collision peers/);
    assert.match(full, /Never animate blur/);
    assert.match(full, /including frame 59; aim for at least 9 frames of final hold/);
    assert.match(brief, /normal grid\/flex flow/);
    assert.match(brief, /including frame 59/);
    assert.match(brief, /object-fit:contain/);
    assert.match(brief, /data-motion-collision="content"/);
    assert.ok(brief.length < 3000);
  }
  assert.match(buildLayoutDirection("16:9", config), /laptop or desktop, 16:10/);
  assert.match(buildLayoutDirection("9:16", config), /upright phone, approximately 9:19\.5/);
  assert.match(buildLayoutDirection("1:1", config), /tablet-like frame, 4:3/);
});

test("local and hosted prompts preserve current copy and avoid generic demonstration text", () => {
  for (const prompt of [buildFrontierMotionPrompt(config), buildLocalMotionPrompt(config)]) {
    assert.match(prompt, /exact on-screen wording/);
    assert.match(prompt, /Existing preferences and optional directions only fill gaps/);
    assert.match(prompt, /do not invent marketing claims/);
    assert.match(prompt, /no scripts, external imports, remote images or animated filters/);
    assert.doesNotMatch(prompt, /Built For Speed|NEW RELEASE/);
  }
  assert.match(buildMotionRepairPrompt("html", config), /supplied CSS/);
  assert.match(buildMotionRepairPrompt("css", config), /supplied HTML/);
  assert.throws(() => buildMotionRepairPrompt("js", config), /Unsupported repair target/);
});

test("one missing half reuses the exact reviewed brief and layout guardrails during repair", async (t) => {
  const calls = [];
  const stream = (content) => new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`,
  );
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request);
    return calls.length === 1
      ? stream("<html_code><div data-motion-safe>FIELD TEST</div></html_code>")
      : stream("<css_code>[data-motion-safe] { margin: 7vmin; }</css_code>");
  });
  const result = await streamChat({
    config,
    message: "Create a product video and show FIELD TEST verbatim",
    studioBrief: "Keep the final caption visible and use a matte background",
    project: { html: "<p>prior private scene</p>", css: "p { color: red; }", history: [] },
    aiConfig: { mode: "api", provider: "nvidia", apiKey: "fixture-only", model: "test/catalog-model" },
    onEvent() {},
  });
  assert.equal(calls.length, 2);
  for (const { messages } of calls) {
    assert.match(messages[0].content, /9:16/);
    assert.match(messages[0].content, /\[data-motion-safe\]/);
    assert.match(messages[0].content, /object-fit:contain/);
    assert.match(messages[1].content, /FIELD TEST verbatim/);
    assert.match(messages[1].content, /use a matte background/);
    assert.doesNotMatch(messages[1].content, /prior private scene/);
  }
  assert.match(result.css, /7vmin/);
  assert.match(result.html, /FIELD TEST/);
});
