const make = (preset) => Object.freeze({ ...preset,
  backdrop: Object.freeze(preset.backdrop), timing: Object.freeze(preset.timing) });

export const VISUAL_PRESETS = Object.freeze({
  business: make({
    name: "Business", backdrop: ["#111820"], surface: "#202936",
    text: "#F9F8F5", muted: "#BBC8D7", accent: "#A5C4F9",
    heading: 'Inter, "IBM Plex Sans", system-ui, sans-serif',
    body: 'Inter, system-ui, sans-serif', weight: 650, tracking: "-0.025em", leading: 1.16,
    tone: "Flat matte surfaces only; no italics, gradient, or decorative bounce. Keep a stable baseline and restrained travel.",
    timing: { micro: 140, exit: 150, entry: 320, narrative: 850, stagger: 35 },
  }),
  creative: make({
    name: "Creative", backdrop: ["#210E33", "#3E1654"], surface: "#2E153D",
    text: "#FAF6FB", muted: "#E4D1F1", accent: "#FFD889",
    heading: '"Space Grotesk", "Arial Black", system-ui, sans-serif',
    body: 'system-ui, sans-serif', weight: 750, tracking: "-0.045em", leading: 1.1,
    tone: "One bounded background gradient if useful. Keep text on contrast-checked flat backing when imagery changes; allow one contained overshoot or expressive cut.",
    timing: { micro: 170, exit: 180, entry: 380, narrative: 1100, stagger: 50 },
  }),
  editorial: make({
    name: "Editorial", backdrop: ["#F7F2E8"], surface: "#EEE5D5",
    text: "#221C15", muted: "#4A3D30", accent: "#62300E",
    heading: 'Georgia, "Times New Roman", serif',
    body: 'system-ui, sans-serif', weight: 650, tracking: "-0.025em", leading: 1.19,
    tone: "Use a warm matte base, a single accent and an unhurried typographic hold; keep captions unobtrusive.",
    timing: { micro: 160, exit: 180, entry: 350, narrative: 1150, stagger: 45 },
  }),
});

export function selectVisualPreset(brief, override) {
  if (Object.hasOwn(VISUAL_PRESETS, override)) return VISUAL_PRESETS[override];
  const text = typeof brief === "string" ? brief : "";
  const latin = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  if (/\b(corporate|enterprise|business|b2b|saas|finance|banking|consulting|legal)\b/i.test(latin) ||
      /(?:कॉर्पोरेट|बिज़नेस|बिजनेस)/u.test(text)) return VISUAL_PRESETS.business;
  if (/\b(creative|playful|fashion|streetwear|chocolate|cafe|gaming|music|festival|creator|d2c)\b/i.test(latin) ||
      /(?:क्रिएटिव|कैफ़े|फैशन)/u.test(text)) return VISUAL_PRESETS.creative;
  return VISUAL_PRESETS.editorial;
}

export function contrastRatio(foreground, background) {
  function luminance(color) {
    if (typeof color !== "string" || !/^#[a-f0-9]{6}$/i.test(color)) {
      throw new TypeError("Contrast needs an opaque 6-digit sRGB hex color.");
    }
    const [r,g,b] = [1,3,5].map((offset) => {
      const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
}

export function describeVisualPreset(preset, { compact = false } = {}) {
  const { timing, backdrop } = preset;
  const description = [
    `Visual system: ${preset.name}; ${preset.tone}`,
    `Palette: base ${backdrop.join(" to ")}, surface ${preset.surface}, text ${preset.text}, muted ${preset.muted}, accent ${preset.accent}. Use 60/30/10 as a loose area heuristic, never over explicit brand direction.`,
    `Type: ${preset.heading}; body ${preset.body}; wrap and check sizing, no network font imports.`,
    `Pacing (ms targets, not fixed if a clip is short): micro ${timing.micro}, exit ${timing.exit}, entry ${timing.entry}, narrative ${timing.narrative}, stagger ${timing.stagger}; preserve a readable hold and respect reduced motion.`,
  ];
  if (!compact) description.push(
    "Check actual composited text backgrounds, including image/gradient states. WCAG AA: 4.5:1 normal and 3:1 large text; AAA: 7:1 normal and 4.5:1 large. Separately, meaningful non-text UI/state boundaries need 3:1 against adjacent colors at AA. Accent is not the only cue. Provide a readable reduced-motion fallback.",
    "Favor transform and opacity when practical; measure rendering instead of assuming filters or transforms always use the GPU. Shift decoration before content; keep motion meaningful.");
  return description.join("\n");
}
