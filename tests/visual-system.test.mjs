import assert from "node:assert/strict";
import { test } from "node:test";
import { selectVisualPreset, VISUAL_PRESETS, contrastRatio } from "../public/visual-system.mjs";
import { createStudioBrief } from "../public/studio-brief.mjs";
import { buildFrontierMotionPrompt, buildLocalMotionPrompt } from "../lib/prompts.mjs";
import { renderKineticScript } from "../lib/kinetic-script.mjs";

test("contrast math and bundled pairs meet AAA normal text on intended opaque backings", () => {
  assert.equal(contrastRatio("#ffffff", "#000000"), 21);
  assert.equal(contrastRatio("#888888", "#888888"), 1);
  assert.throws(() => contrastRatio("#fff", "transparent"), /opaque/);
  for (const preset of Object.values(VISUAL_PRESETS)) {
    for (const bg of [...preset.backdrop, preset.surface]) {
      for (const color of [preset.text, preset.muted, preset.accent]) {
        assert.ok(contrastRatio(color, bg) >= 7, `${preset.name}: ${color} against ${bg}`);
      }
    }
  }
  const rgb = color => [1,3,5].map(i => parseInt(color.slice(i, i+2), 16));
  const [darker, lighter] = VISUAL_PRESETS.creative.backdrop.map(rgb);
  assert.ok(darker.every((channel, i) => channel <= lighter[i]), "sRGB interpolation cannot be lighter than its lightest endpoint");
});

test("explicit business signals beat playful keywords; known creative and Hindi terms classify deterministically", () => {
  assert.equal(selectVisualPreset("Playful banking video").name, "Business");
  assert.equal(selectVisualPreset("Cafe launch video").name, "Creative");
  assert.equal(selectVisualPreset("Café launch video").name, "Creative");
  assert.equal(selectVisualPreset("कॉर्पोरेट प्रोमो").name, "Business");
  assert.equal(selectVisualPreset("A title card").name, "Editorial");
  assert.equal(selectVisualPreset("Finance intro", "creative").name, "Creative");
});

test("generation and editable Auto-Enhance share domain tokens without hiding the original user request", () => {
  const config = { aspectRatio: "9:16", width: 720, height: 1280, duration: 30, fps: 120 };
  for (const message of ["Create a playful fashion product video", "Create a finance workflow video", "Design an Editorial title card"]) {
    const expected = selectVisualPreset(message);
    for (const style of ["auto","workflow","data","editorial","product","kinetic"]) {
      const draft = createStudioBrief({ message, ratio: "9:16", duration: 30, fps: 120, style });
      assert.ok(draft.length <= 3000, `review limit exceeded: ${style}`);
      assert.ok(draft.includes(`Visual system: ${expected.name}`));
      assert.ok(draft.includes(expected.backdrop[0]));
      assert.match(draft, /reduced motion/);
    }
    for (const prompt of [buildLocalMotionPrompt(config,message), buildFrontierMotionPrompt(config,message)]) {
      assert.ok(prompt.includes(`Visual system: ${expected.name}`));
      assert.match(prompt, /4\.5:1 normal and 3:1 large text; AAA: 7:1 normal and 4\.5:1 large/);
      assert.match(prompt, /non-text UI\/state boundaries need 3:1/);
      assert.match(prompt, /instead of assuming filters or transforms always use the GPU/);
    }
  }
});

test("offline scene generator applies domain style and holds the last scene without changing supplied words", () => {
  const corporate = renderKineticScript("/script Business rollout | Keep this exact", 2);
  const creative = renderKineticScript("/script Café launch | Keep this exact", 2);
  assert.doesNotMatch(corporate.css, /linear-gradient/);
  assert.match(creative.css, /linear-gradient\(145deg in srgb/);
  for (const scene of [corporate, creative]) {
    assert.match(scene.html, /Keep this exact/);
    assert.match(scene.css, /prefers-reduced-motion/);
    assert.match(scene.css, /animation-delay: 1\.0000s/);
    assert.match(scene.css, /@keyframes kinetic-final/);
    assert.match(scene.css, /100% \{ opacity: 1; transform: none; \}/);
  }
});

test("crowded offline scenes report a timing tradeoff, never overwrite words or clip length", () => {
  const fast = renderKineticScript("/script First beat | Second beat | Third beat", 1);
  assert.match(fast.reply, /Timing note: try [0-9.]+s or fewer beats/);
  assert.match(fast.css, /kinetic-beat 0.3333s/);
  assert.equal(fast.voiceover, "First beat\nSecond beat\nThird beat");
  const long = renderKineticScript("/script " + Array.from({length:6}, () => "Unchanged text ".repeat(8).trim()).join(" | "), 1);
  assert.match(long.reply, /split this clip/);
  assert.doesNotMatch(renderKineticScript("/script One short beat", 12).reply, /Timing note/);
});
