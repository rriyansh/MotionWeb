// Self-contained so the trusted sandbox bridge and Playwright can serialize it.
// No selectors, code, or external locations are accepted from the caller.
export function measureMotionGeometry({ timeMs = 0 } = {}, doc = document) {
  const width = doc.documentElement.clientWidth;
  const height = doc.documentElement.clientHeight;
  const view = doc.defaultView;
  const maxLayers = 64;
  const maxIssues = 24;
  const epsilon = 1;
  const layers = [];
  const issues = [];
  const round = (n) => Math.round(n * 100) / 100;
  const report = { timeMs: round(timeMs), width, height, layerCount: 0, truncated: false, issues };
  const all = doc.querySelectorAll('[data-motion-safe], [data-motion-layout="studio"] [data-motion-collision]');
  const clips = (value) => /^(hidden|clip|scroll|auto)$/.test(value);
  const add = (issue) => {
    if (issues.length < maxIssues) issues.push(issue);
    else report.truncated = true;
  };
  // Limit DOM scanning even if declarations are mostly decorative or hidden.
  for (let i = 0; i < Math.min(all.length, 512); i++) {
    const el = all[i];
    if (el.closest("[data-motion-decoration]")) continue;
    const style = view.getComputedStyle(el);
    if (style.visibility !== "visible" || Number(style.opacity) === 0) continue;
    if (typeof el.checkVisibility === "function" && !el.checkVisibility({
      opacityProperty: true, contentVisibilityAuto: true, visibilityProperty: true,
    })) continue;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    if (layers.length === maxLayers) { report.truncated = true; break; }
    const label = (el.getAttribute("data-motion-label") || el.id || `layer ${i + 1}`).trim().slice(0, 96) || `layer ${i + 1}`;
    const studio = el.closest('[data-motion-layout="studio"]');
    // Studio peers default to a shared group. Custom scenes retain opt-in semantics.
    const group = (el.getAttribute("data-motion-collision") || "").trim() || (studio ? "content" : "");
    const box = { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) };
    const safeInset = studio && studio !== el ? 0.05 : 0;
    const insetX = width * safeInset;
    const insetY = height * safeInset;
    if (rect.left < insetX - epsilon || rect.top < insetY - epsilon || rect.right > width - insetX + epsilon || rect.bottom > height - insetY + epsilon) {
      add({ type: "overflow", layer: label, box, ...(safeInset ? { safeInset } : {}) });
    }
    if (el instanceof view.HTMLElement) {
      const axes = [];
      if (clips(style.overflowX) && el.scrollWidth - el.clientWidth > epsilon) axes.push("x");
      if (clips(style.overflowY) && el.scrollHeight - el.clientHeight > epsilon) axes.push("y");
      // Scroll metrics cannot separate intentional decorative overflow.
      // When decoration is nested here, check marked in-flow descendants
      // individually instead of treating the container's scroll size as proof.
      if (axes.length && !el.querySelector("[data-motion-decoration]")) {
        add({ type: "clipping", layer: label, axes });
      }
      if (style.position !== "absolute" && style.position !== "fixed") {
        let parent = el.parentElement;
        let depth = 0;
        // Conservative check for untransformed in-flow HTML descendants.
        while (parent && parent !== doc.documentElement && depth++ < 32) {
          const ps = view.getComputedStyle(parent);
          if (ps.transform !== "none" || ps.scale !== "none" || ps.rotate !== "none" ||
              ps.translate !== "none" || ps.perspective !== "none") break;
          if (parent instanceof view.HTMLElement && (clips(ps.overflowX) || clips(ps.overflowY))) {
            const pr = parent.getBoundingClientRect();
            const left = pr.left + parent.clientLeft;
            const top = pr.top + parent.clientTop;
            const clipped = [];
            if (clips(ps.overflowX) && (rect.left < left - epsilon || rect.right > left + parent.clientWidth + epsilon)) clipped.push("x");
            if (clips(ps.overflowY) && (rect.top < top - epsilon || rect.bottom > top + parent.clientHeight + epsilon)) clipped.push("y");
            if (clipped.length) {
              const ancestor = (parent.getAttribute("data-motion-label") || parent.id || "ancestor container").slice(0, 96);
              add({ type: "clipping", layer: label, ancestor, axes: clipped });
              break;
            }
          }
          parent = parent.parentElement;
        }
      }
    }
    for (const other of layers) {
      if (!group || group !== other.group || el.contains(other.el) || other.el.contains(el)) continue;
      const overlapWidth = Math.min(rect.right, other.rect.right) - Math.max(rect.left, other.rect.left);
      const overlapHeight = Math.min(rect.bottom, other.rect.bottom) - Math.max(rect.top, other.rect.top);
      if (overlapWidth > epsilon && overlapHeight > epsilon) {
        add({ type: "collision", layer: label, other: other.label, overlap: { width: round(overlapWidth), height: round(overlapHeight) } });
      }
    }
    layers.push({ el, rect, label, group });
  }
  if (all.length > 512) report.truncated = true;
  report.layerCount = layers.length;
  return report;
}
