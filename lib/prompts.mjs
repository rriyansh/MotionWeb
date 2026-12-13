import { describeVisualPreset, selectVisualPreset } from "../public/visual-system.mjs";
import { buildLayoutDirection } from "../public/layout-director.mjs";

import { recipe, synthesis } from "../public/motion-kit.mjs";

function layoutFor(config) {
  return buildLayoutDirection(config.aspectRatio, { duration: config.duration, fps: config.fps });
}

const copyRule = "Preserve the user's exact on-screen wording, names, supplied numbers, palette and fixed timing. Existing preferences and optional directions only fill gaps; do not invent marketing claims, a new CTA, brand assets or example copy.";

const timelineContract = `VISIBLE TIMELINE CONTRACT:
- Use the configured duration as a single timeline. For each beat give an entry, a readable hold, and an exit; later beats start hidden and end hidden unless the final hold is intentional. Child animation offsets include their parent beat's global start time.
- Connect each important movement to a named @keyframes on an actual scene selector. Move the main subject with visibly different transform states; when kinetic typography is requested, animate words or letter groups individually with tight stagger and keep the full phrase readable during the hold.
- A poster is a still export, not a foreground overlay. Do not stack a permanent poster over the video. Use the first composition as a frame-zero poster. Put reduced-motion overrides after animation declarations and leave one readable frame.
- Start with the main choreography and finish every code block. No TODOs, ellipses, fake image URLs, or claims that a CSS illustration is a photo. Prefer coherent motion over decorative code volume. Check the title at the start, the main transformation midway, and the final hold.`;

function outputFor() {
  return `Use these tags in order. Write complete inner body HTML and complete CSS, no Markdown fences:
<analysis>One concise design and timing plan.</analysis>
<html_code>Complete inner body HTML.</html_code>
<css_code>Complete CSS and keyframes.</css_code>
<reply>One sentence describing the outcome.</reply>`;
}

export function buildFrontierMotionPrompt(config, brief) {
  return `You are MotionWeb, a motion graphics designer producing original motion in deterministic HTML and CSS.
Canvas: ${config.aspectRatio} (${config.width}×${config.height}), ${config.duration}s, ${config.fps}fps.
${copyRule}

Choose the story shape that fits the actual brief: product friction → action → result; editorial one takeaway at a time; or kinetic type with one deliberate phrase per beat. For short clips keep a single composition instead of rushing multiple scenes.

${describeVisualPreset(selectVisualPreset(brief))}

${layoutFor(config)}

${recipe(brief || "")}
${synthesis}

${timelineContract}

${outputFor()}`;
}

export function buildLocalMotionPrompt(config, brief) {
  return `Create a complete short motion graphic in pure HTML/CSS; canvas ${config.aspectRatio} (${config.width}×${config.height}), ${config.duration}s at ${config.fps}fps.
${copyRule}
Use one focal idea per beat and system font fallbacks. Finish both code tags before your reply. No sample text.

${describeVisualPreset(selectVisualPreset(brief))}

${layoutFor(config)}

${recipe(brief || "")}
${synthesis}

${timelineContract}

${outputFor()}`;
}

export function buildMotionRepairPrompt(target, config, brief) {
  if (target !== "html" && target !== "css") throw new TypeError("Unsupported repair target");
  const other = target === "html" ? "CSS" : "HTML";
  const output = target === "html" ? "valid inner body HTML" : "complete CSS and keyframes";
  return `Output ONLY ${output} in <${target}_code>...</${target}_code> to match the supplied ${other}. Keep existing selectors, requested literal copy, timing and structure; replace the incomplete half in full, not a continuation fragment. No scripts or imports. Canvas: ${config.aspectRatio}, ${config.duration}s at ${config.fps}fps.
${copyRule}
${describeVisualPreset(selectVisualPreset(brief))}

${layoutFor(config)}

${recipe(brief || "")}
${synthesis}

${timelineContract}`;
}

export function buildReferenceAddendum(frameCount) {
  return `REFERENCE VISUAL ATTACHED (${frameCount} keyframe${frameCount > 1 ? "s" : ""}):
Analyze only the supplied reference visual(s): distinguish directly observed palette, typography, layout and pacing between samples from guesses about the original source or complete timeline. Apply transferable visual principles to an original composition consistent with the user's prompt. Do not reproduce unsupplied logos, proprietary artwork or exact shots.`;
}

export function buildChatSystemPrompt(config) {
  return `You are Motion Web, a senior motion-graphics studio AI assistant.
Current workspace: ${config.aspectRatio} (${config.width}x${config.height}), ${config.duration}s @ ${config.fps}fps.
Reply naturally and concisely. Never output raw HTML or CSS code in casual chat.`;
}
