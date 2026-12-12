import { selectVisualPreset } from "./visual-system.mjs";

export const choices = {
  scene: ["dashboard", "type", "brand"],
  theme: ["business", "creative", "editorial"],
  card: ["bento", "tilt", "flip", "fan", "beam", "expand", "lift"],
  type: ["words", "line", "wave", "pop", "underline"],
  curve: ["smooth", "spring", "snap"],
  finish: ["glass", "soft", "matte"],
  life: ["parallax", "float", "breathe", "off"],
};

export function resolveLook(message, options = {}) {
  const scene = /kinetic|typography|lettering/i.test(message) ? "type"
    : /brand|café|coffee|fashion|consumer|beauty|soda|shoes|skincare/i.test(message) ? "brand" : "dashboard";
  const look = { scene, theme: selectVisualPreset(message).name.toLowerCase(),
    card: "bento", type: "words", curve: "smooth", finish: "glass", life: "parallax" };
  for (const [key, list] of Object.entries(choices)) {
    const requested = list.find(value => new RegExp("\\b" + value + "\\b","i").test(message));
    look[key] = list.includes(options[key]) ? options[key] : requested || look[key];
    if (key === "scene" && look.scene !== "dashboard") {
      Object.assign(look, { card: look.scene === "type" ? "expand" : "fan", type: "underline", curve: "spring", life: "float" });
      if (look.theme === "editorial" && !/light|editorial/i.test(message)) look.theme = "creative";
    }
  }
  if (/\blight\b/i.test(message) && !choices.theme.includes(options.theme)) look.theme = "editorial";
  if (/\bdark\b/i.test(message) && !choices.theme.includes(options.theme)) look.theme = "business";
  return look;
}

export function recipe(message, options) {
  const p = resolveLook(message, options);
  return `Studio defaults: ${p.scene}, ${p.theme}, ${p.card} cards, ${p.type} reveal, ${p.curve} curve, ${p.finish} finish, ambient ${p.life}. Enter 300–450ms, exit 150–220ms. Budget 3 words/s. Use data-motion-layout="studio" and data-motion-safe. If allowed, layer rim light, twin shadows, grain and one glint behind copy. AA 4.5:1.`;
}

export const synthesis = `Choose one technique per role. On light/dark brand surfaces use a three-stop wash, peripheral glow, fine static noise, specular rim and two soft shadows unless matte. Use one quiet breathing glow, floating shape or parallax layer and one clipped shimmer. Keep copy still. Enter 300–450ms, exit 150–220ms, allow 3 words/s. Drop beats before shortening holds. Sample a damped spring with restrained anticipation, overshoot and follow-through. No infinite camera movement.
Examples (adapt structure only, never copy sample wording):
SaaS dashboard → <main data-motion-layout="studio" data-motion-safe><section data-motion-safe data-motion-collision="content">…</section></main>. Stagger a bento grid in a window. Lift one tile, move a cursor to its control, ripple on contact, then reveal a reserved notification. Grow charts from a common baseline and roll supplied counters to exact values. Without data use interaction progress.
Kinetic promo → mask a line or stagger words from translateY(100%), wave graphemes or elastic pop, then sweep an underline with scaleX. Exit fully before the next phrase. Preserve word shaping.
Consumer launch → fan a deck from a shared origin, tilt or flip in perspective, morph the hero card to full width or trace its edge with a light beam. Use a phone for portrait UI. Keep readable faces front-on at rest. Mark all meaningful boxes safe and group peers. Use @media(prefers-reduced-motion:reduce) for a readable still.`;
