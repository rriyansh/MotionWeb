const escapeHtml = (text) => text.replace(/[&<>"']/g,
  (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export function renderKineticScript(message, duration) {
  const raw = message.replace(/^\/script(?:\s+|$)/i, "").trim();
  const beats = raw.split("|").map((beat) => beat.trim());
  if (beats.length > 6 || beats.some((beat) => !beat || [...beat].length > 120)) {
    throw new Error("Use /script Hook | Caption | Call to action (1–6 beats, up to 120 characters each).");
  }
  const frames = beats.map((beat, index) =>
    `  <div class="kinetic-beat kinetic-beat-${index + 1}">${escapeHtml(beat)}</div>`);
  const timing = beats.map((_, index) =>
    `.kinetic-beat-${index + 1} { animation-delay: ${(index * duration / beats.length).toFixed(4)}s; }`);
  return {
    intent: "code",
    reply: `Created an editable ${beats.length}-beat script and narration draft locally. No model was called.`,
    html: `<div class="kinetic-script">\n${frames.join("\n")}\n</div>`,
    css: [
      ".kinetic-script { position: fixed; inset: 0; background: #121214; color: #fafafa; font-family: system-ui, sans-serif; }",
      `.kinetic-beat { position: absolute; inset: 10%; display: grid; place-content: center; text-align: center; font-size: clamp(1rem, 7vmin, 7rem); font-weight: 750; line-height: 1.12; overflow-wrap: anywhere; opacity: 0; animation: kinetic-beat ${(duration / beats.length).toFixed(4)}s ease both; }`,
      ...timing,
      "@keyframes kinetic-beat { 0% { opacity: 0; transform: translateY(0.25em); } 14%, 85% { opacity: 1; transform: translateY(0); } 100% { opacity: 0; transform: translateY(-0.1em); } }",
    ].join("\n"),
    voiceover: beats.join("\n"),
    memoryAdded: false,
    codeUpdated: true,
  };
}
