// Editorial targets, not a validator or a promise about arbitrary generated CSS.
const layouts = Object.freeze({
  "16:9": Object.freeze({
    layout: "use a two-column safe grid only when both sides fit; otherwise stack",
    device: "landscape laptop or desktop, 16:10 wrapper unless the real media is another ratio",
  }),
  "9:16": Object.freeze({
    layout: "use a central vertical stack; avoid side-by-side prose and reserve space above and below",
    device: "upright phone, approximately 9:19.5; use the real media ratio when available",
  }),
  "1:1": Object.freeze({
    layout: "center one focal element with separate headline and caption rows",
    device: "compact tablet-like frame, 4:3 or 3:4 matching content orientation",
  }),
});

export function buildLayoutDirection(ratio, { compact = false, duration = 12, fps = 30 } = {}) {
  const plan = Object.hasOwn(layouts, ratio) ? layouts[ratio] : layouts["16:9"];
  const time = Number.isFinite(duration) && duration >= 1 && duration <= 30 ? duration : 12;
  const rate = [30, 60, 120].includes(fps) ? fps : 30;
  const minimum = Math.ceil(Math.min(0.3, time * 0.15) * rate);
  const layout = `Safe flow: ${plan.layout}. Keep readable content in normal grid/flex flow, then animate child wrappers. Reserve about 7% edge clearance; wrap long text, use min-width:0 on tracks and shrink decorative elements before type.`;
  const media = `Media & devices: preserve the supplied image/video aspect ratio with object-fit:contain. Use cover only for decorative backgrounds where crop cannot remove meaning. Match device to the requested format (${plan.device}); never stretch media or invent branding.`;
  const glass = "Glass: optional, never override a flat or matte brief. At most one static frosted layer per focal region: 1px alpha edge, restrained shadow, 12–18px static blur and near-opaque fallback. Never animate blur or stack frosted layers.";
  const timing = `Choreography: establish one focal hierarchy per beat. Separate outgoing/incoming text with non-overlapping visible windows. Hold the closing frame, including frame ${Math.round(time * rate) - 1}; aim for at least ${minimum} frames of final hold. Prefer transform/opacity with cubic-bezier(0.22,1,0.36,1). Use one contained anticipation or damped settle, not both repeatedly; stagger 30–60ms only if it fits the slot. Keep the camera still while reading or listening to narration.`;
  const peers = 'Audit markers: assign data-motion-collision="content" to sibling readable boxes that must not touch or cross; give intentionally overlapping or independent visuals a separate group or no marker. Never use a wrapper and its child as collision peers.';
  if (compact) return [
    `Safe flow: ${plan.layout}. Use normal grid/flex flow, allow wrapping and keep 7% edge clearance.`,
    'Mark readable siblings with data-motion-collision="content", not wrappers and descendants.',
    `Media: use object-fit:contain; preserve the native ratio. Device cue: ${plan.device}.`,
    "Glass: optional single static layer, 1px edge, readable fallback. Never animate blur.",
    `Keep visible text slots separate; hold the close including frame ${Math.round(time * rate) - 1}. Keep camera still under narration.`,
  ].join("\n");
  return [
    layout,
    "Frame contract: put [data-motion-safe] on the full-frame relative stage and on meaningful text/device/media content boxes; place those boxes within the inner padded safe grid. Reserve [data-motion-decoration] for clipped decorative backgrounds, not text or controls.",
    peers,
    "Use box-sizing:border-box; stage inline-size:100%; block-size:100%; min-inline-size:0. Use bounded vmin or clamp() fonts, minmax(0,1fr) grid tracks and portrait-aware media queries. Do not position all text with fixed x/y coordinates or depend on clipping to hide a bad layout.",
    media,
    glass,
    timing,
    "Use complete deterministic HTML + CSS with animation-fill-mode:both and no scripts, external imports, remote images or animated filters. Check both the rest pose and transition extremes: readable text, no unintended crossing/clipping, and clean first/last frames.",
  ].join("\n");
}
