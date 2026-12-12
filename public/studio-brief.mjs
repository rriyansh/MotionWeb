export const MAX_STUDIO_BRIEF_LENGTH = 3_000;

const styles = Object.freeze({
  editorial: {
    name: "Editorial",
    type: "Use a stable reading grid, one high-contrast display line, and restrained captions. Test legibility at thumbnail size.",
    color: "Matte neutrals with one accent; sample fallback #15161A / #F3F1EB / #C6AA74. Brand palette overrides this.",
    easing: "Settle with cubic-bezier(0.22, 1, 0.36, 1), then hold. Prefer low travel and clean cuts to decoration.",
    action: "Open on the headline; reveal one supporting idea; hold a clean end card.",
    audio: "Optional quiet transition tick, with silence during reading holds.",
  },
  product: {
    name: "Product Reveal",
    type: "Lead with one bold short headline. Center a single product or UI focal point and keep the supporting copy secondary.",
    color: "One contrasting accent against a graphite backdrop; sample fallback #10131A / #F7F8FB / #7E9FFF. Use exact supplied colors first.",
    easing: "Use cubic-bezier(0.20, 0.80, 0.20, 1) for entrances. Add at most a shallow tilt to the product, not to reading text.",
    action: "Introduce the promise, reveal the actual product or a neutral schematic, then hold the real call to action if supplied.",
    audio: "Optional soft reveal whoosh and one end-card tick; duck under narration.",
  },
  kinetic: {
    name: "Kinetic Type",
    type: "Put one verb or central idea on each beat. Keep supporting labels small and leave a clean wordmark-safe margin.",
    color: "A high-contrast two-tone base and one accent; sample fallback #17131C / #FFF5FF / #CF9AE2. Preserve the brand palette when given.",
    easing: "Match the motion to the word. Use cubic-bezier(0.22, 1, 0.36, 1) as the default and at most one restrained overshoot.",
    action: "Set an opening hit, articulate one verb or phrase at a time, then settle to a static readable finish.",
    audio: "Optional short per-beat accents; do not fill every transition with sound.",
  },
});

export function detectIntent(message, hasReference) {
  if (hasReference) return "code";
  const text = message.trim();
  const wordCount = text.split(/\s+/).length;

  const pureChatPattern =
    /^(hi+|hey+|hello+|yo+|sup|namaste|hlo|thanks|thank you|ok|okay|cool|nice|who are you|what can you do|how are you|help|test)[!?. ]*$/i;
  if (pureChatPattern.test(text)) {
    return "chat";
  }

  const codeKeywords =
    /\b(create|make|build|generate|design|animate|animation|video|intro|outro|promo|ad|scene|slide|page|change|update|edit|fix|improve|redesign|color|background|bg|text|title|headline|heading|font|faster|slower|bigger|smaller|add|remove|replace|html|css|fade|bounce|zoom|rotate|spin|glow|neon|logo|card|button|banner|reel|short|kinetic|typography|minimal|modern|glass|dark|light|black|white|purple|blue|gradient|transition|loop|frame|business|startup|product|launch|character|macbook|laptop|dashboard|voiceover|narration|bana|banao|banado|karo|kardo|badlo|hatao|daalo|bada|chota)\b/i;

  return codeKeywords.test(text) || wordCount >= 9 ? "code" : "chat";
}

const seconds = (s) => Number(s.toFixed(2)).toString();

export function createStudioBrief({ message, ratio, duration, fps, style }) {
  const text = typeof message === "string" ? message.trim() : "";
  if (!text || /^\/script(?:\s|$)/i.test(text) || detectIntent(text, false) !== "code") return "";
  const span = Number(duration);
  if (!Number.isFinite(span) || span < 1 || span > 30 ||
      !["16:9", "9:16", "1:1"].includes(ratio) || ![30, 60, 120].includes(fps)) {
    return "";
  }
  const defaultStyle = /\b(typography|kinetic|words?|lettering)\b/i.test(text) ? "kinetic"
    : /\b(app|launch|product|promo|interface|dashboard|feature|demo)\b/i.test(text) ? "product"
    : "editorial";
  const design = Object.hasOwn(styles, style) ? styles[style] : styles[defaultStyle];
  const portrait = ratio === "9:16";
  const timing = span < 3
    ? `0–${seconds(span * 0.45)}s introduce one idea; ${seconds(span * 0.45)}–${seconds(span)}s settle and hold. Skip additional scenes.`
    : `0–${seconds(span * 0.22)}s opening hook; ${seconds(span * 0.22)}–${seconds(span * 0.76)}s main reveal; ${seconds(span * 0.76)}–${seconds(span)}s readable closing hold.`;
  return [
    `Direction: ${design.name}. Follow the original request over these optional suggestions. Do not add unsupported claims, sample metrics, placeholder logos, or unrelated content.`,
    `Scenes: ${design.action}`,
    `Timing: ${timing} Target ${fps} FPS; align animation and audio cues to frame boundaries.`,
    `Layout: ${ratio}; ${portrait ? "use a central vertical stack and allow breathing room near top and bottom" : "keep a clear focal point and generous balanced margins"}. Keep type inside the safe area.`,
    `Typography: ${design.type}`,
    `Palette: ${design.color}`,
    `Motion: ${design.easing}`,
    `Audio: ${design.audio} Treat cues as suggestions only; do not play audio from generated code.`,
  ].join("\n");
}

export function normalizeStudioBrief(value) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > MAX_STUDIO_BRIEF_LENGTH ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new Error("Studio brief must be plain text of 3,000 characters or fewer.");
  }
  return value.trim();
}
