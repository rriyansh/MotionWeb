import assert from "node:assert/strict";
import { test } from "node:test";
import { createStudioBrief, normalizeStudioBrief } from "../public/studio-brief.mjs";
import { streamChat } from "../lib/ai.mjs";

const defaults = { message: "Make a launch video for my app", ratio: "9:16", duration: 12, fps: 60, style: "auto" };

test("locally curated motion presets set readable hierarchy, concrete timing and optional audio", () => {
  const draft = createStudioBrief(defaults);
  assert.match(draft, /Product Reveal/);
  assert.match(draft, /2\.64–9\.12s main reveal/);
  assert.match(draft, /Target 60 FPS/);
  assert.match(draft, /central vertical stack/);
  assert.match(draft, /original request over these optional suggestions/);
  assert.match(draft, /do not play audio from generated code/);
  assert.match(createStudioBrief({ ...defaults, style: "editorial" }), /Editorial/);
  assert.match(createStudioBrief({ ...defaults, message: "Animate kinetic typography" }), /Kinetic Type/);
  assert.match(createStudioBrief({ ...defaults, duration: 1 }), /Skip additional scenes/);
});

test("auto direction distinguishes product launches, workflows and data stories in English and Hinglish", () => {
  const workflow = createStudioBrief({ ...defaults, message: "App kaise kaam karta hai, ek video banao" });
  assert.match(workflow, /Direction: Workflow Explainer/);
  assert.match(workflow, /Frames 0–143.*144–561.*562–719/);
  assert.match(workflow, /Reuse the same visual anchor/);
  assert.match(workflow, /verbatim on-screen wording/);
  const data = createStudioBrief({ ...defaults, message: "रिपोर्ट का चार्ट दिखाने के लिए वीडियो बनाओ" });
  assert.match(data, /Direction: Data Story/);
  assert.match(data, /Never invent a number/);
  assert.match(data, /no numeric chart/);
  assert.match(createStudioBrief({ ...defaults, message: "Make a product workflow tutorial" }), /Workflow Explainer/);
  assert.match(createStudioBrief({ ...defaults, message: "Make a chart and animate the product metrics", style: "editorial" }), /Direction: Editorial/);
  const short = createStudioBrief({ ...defaults, message: "Make a workflow video", duration: 2 });
  assert.match(short, /Skip additional scenes/);
  assert.doesNotMatch(short, /Frames 0–/);
});

test("plain chat, local scripts, empty prompts, and invalid timing receive no suggestions", () => {
  for (const message of ["Hi", "What can you do?", "", "/script Hook | CTA"]) {
    assert.equal(createStudioBrief({ ...defaults, message }), "", message);
  }
  for (const args of [{ duration: Infinity }, { duration: 31 }, { fps: 1000 }, { ratio: "1:100" }]) {
    assert.equal(createStudioBrief({ ...defaults, ...args }), "");
  }
});

test("server accepts the exact reviewed plain text and rejects unbounded or binary briefs", () => {
  assert.equal(normalizeStudioBrief("first line\nsecond line\twith spacing"), "first line\nsecond line\twith spacing");
  assert.equal(normalizeStudioBrief(undefined), "");
  for (const value of [null, 1, {}, "x".repeat(3001), "bad\0text"]) {
    assert.throws(() => normalizeStudioBrief(value), /plain text/);
  }
});

test("even a direct /script request remains local and ignores a supplied direction", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", () => { throw new Error("Should remain local"); });
  const result = await streamChat({
    message: "/script Exact words | End",
    project: {},
    config: defaults,
    studioBrief: "Do not use this text",
    onEvent() {},
  });
  assert.equal(calls.mock.callCount(), 0);
  assert.match(result.html, /Exact words/);
  assert.doesNotMatch(result.html, /Do not use this text/);
});
