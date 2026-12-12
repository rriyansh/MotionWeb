import { selectVisualPreset } from "../public/visual-system.mjs";

const escapeHtml = (text) => text.replace(/[&<>"']/g,
  (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export function renderKineticScript(message, duration) {
  const raw = message.replace(/^\/script(?:\s+|$)/i, "").trim();
  const beats = raw.split("|").map((beat) => beat.trim());
  if (beats.length > 6 || beats.some((beat) => !beat || [...beat].length > 120)) {
    throw new Error("Use /script Hook | Caption | Call to action (1–6 beats, up to 120 characters each).");
  }
  const style = selectVisualPreset(raw);
  const slot = duration / beats.length;
  const enter = Math.min(style.timing.entry / 1000, slot * 0.20);
  const exit = Math.min(style.timing.exit / 1000, slot * 0.20);
  const readingTarget = Math.max(...beats.map((beat) => Math.max(
    0.65, beat.split(/\s+/u).length / 3, [...beat].length / 18,
  )));
  const holdNote = slot - enter - exit < readingTarget
    ? (() => {
      const longer = Math.ceil((readingTarget + (style.timing.entry + style.timing.exit) / 1000) * beats.length * 10) / 10;
      return longer <= 30
        ? ` Timing note: try ${longer}s or fewer beats for a more readable hold.`
        : " Timing note: split this clip or use fewer beats for a more readable hold.";
    })()
    : "";
  const entryMark = (100 * enter / slot).toFixed(3);
  const exitMark = (100 * (1 - exit / slot)).toFixed(3);
  const background = style.backdrop.length > 1
    ? `linear-gradient(145deg in srgb, ${style.backdrop.join(", ")})` : style.backdrop[0];
  const travel = style.name === "Creative" ? "0.28em" : "0.12em";
  const frames = beats.map((beat, index) =>
    `  <div class="kinetic-beat kinetic-beat-${index + 1}" data-motion-safe><span>${escapeHtml(beat)}</span></div>`);
  const timing = beats.map((_, index) =>
    `.kinetic-beat-${index + 1} { animation-delay: ${(index * slot).toFixed(4)}s; }`);
  return {
    intent: "code",
    reply: `Created an editable ${beats.length}-beat script and narration draft locally. No model was called.${holdNote}`,
    html: `<div class="kinetic-script" data-motion-safe>\n${frames.join("\n")}\n</div>`,
    css: [
      `.kinetic-script { position: fixed; inset: 0; overflow: hidden; background: ${style.backdrop[0]}; background: ${background}; color: ${style.text}; font-family: ${style.heading}; }`,
      `.kinetic-beat { position: absolute; inset: 10%; min-width: 0; display: grid; place-content: center; text-align: center; font-size: clamp(1rem, 7vmin, 7rem); font-weight: ${style.weight}; letter-spacing: ${style.tracking}; line-height: ${style.leading}; overflow-wrap: anywhere; opacity: 0; animation: kinetic-beat ${slot.toFixed(4)}s linear both; }`,
      `.kinetic-beat > span { display: block; box-shadow: inset 0 -0.045em ${style.accent}; padding-bottom: 0.12em; }`,
      ...timing,
      ".kinetic-beat:last-child { animation-name: kinetic-final; }",
      `@keyframes kinetic-beat { 0% { opacity: 0; transform: translateY(${travel}); animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1); } ${entryMark}%, ${exitMark}% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(-0.10em); } }`,
      `@keyframes kinetic-final { 0% { opacity: 0; transform: translateY(${travel}); animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1); } ${entryMark}%, 100% { opacity: 1; transform: none; } }`,
      `@media (prefers-reduced-motion: reduce) { .kinetic-script { display: grid; align-content: center; padding: 8vmin; gap: min(2.2vmin, 1rem); overflow: auto; } .kinetic-beat { position: static; opacity: 1; animation: none !important; font-family: ${style.body}; font-size: clamp(.8rem, ${beats.length > 3 ? "3.3" : "5"}vmin, 2.4rem); } }`,
    ].join("\n"),
    voiceover: beats.join("\n"),
    memoryAdded: false,
    codeUpdated: true,
  };
}
