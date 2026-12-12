export const SOURCE_EXTENSIONS = Object.freeze({ html: "html", react: "mjs", svg: "svg" });

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

export function buildExportDocument(html, css) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MotionWeb composition</title>
<style>
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 100vw; height: 100vh; overflow: hidden; }
${css.replace(/<\/style/gi, "<\\/style")}
</style>
</head>
<body>${html}</body>
</html>`;
}

async function sanitizeHtml(page, html) {
  return page.evaluate((source) => {
    // Parse into an inert template, not the live document.
    const template = document.createElement("template");
    template.innerHTML = source;
    const discard = new Set([
      "script", "base", "meta", "link", "iframe", "frame", "frameset", "object", "embed",
      "portal", "fencedframe", "template", "noscript", "audio", "video", "source", "track",
      "foreignobject", "animate", "animatetransform", "animatemotion", "animatecolor",
      "discard", "set", "mpath",
    ]);
    const navigation = new Set([
      "action", "formaction", "ping", "target", "srcset", "srcdoc", "background", "manifest",
      "poster", "archive", "codebase", "longdesc", "attributionsrc", "xml:base",
    ]);
    const nodes = template.content.querySelectorAll("*");
    if (nodes.length > 30_000) throw new Error("HTML source exceeds 30,000 elements.");
    for (const element of nodes) {
      const tag = element.localName.toLowerCase();
      if (discard.has(tag)) {
        element.remove();
        continue;
      }
      for (const attribute of [...element.attributes]) {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();
        const isSvgFragment = element.namespaceURI === "http://www.w3.org/2000/svg"
          && tag !== "a" && /^#[A-Za-z_][\w.-]*$/.test(value);
        const isEmbeddedImage = tag === "img"
          && /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)(?:;[^,]*)?,/i.test(value);
        if (name.startsWith("on") || navigation.has(name)
          || ((name === "href" || name === "xlink:href") && !isSvgFragment)
          || (name === "src" && !isEmbeddedImage)) {
          element.removeAttributeNode(attribute);
        }
      }
    }
    return template.innerHTML;
  }, html);
}

function asReact(documentSource, width, height) {
  // A JS string literal is code, never a template concatenation with user markup.
  const embedded = JSON.stringify(documentSource).replace(/[<\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `import { createElement } from "react";

const composition = ${embedded};
const ratio = "${width} / ${height}";

export default function MotionWebComposition({ title = "MotionWeb composition", className } = {}) {
  return createElement("iframe", {
    title, className, srcDoc: composition, sandbox: "", referrerPolicy: "no-referrer",
    style: { display: "block", width: "100%", aspectRatio: ratio, border: 0 },
  });
}
`;
}

async function validateSvg(page, source) {
  if (Buffer.byteLength(source) > 1_000_000) throw new Error("SVG source exceeds 1 MB.");
  if (/<!\s*(?:doctype|entity)/i.test(source)) throw new Error("SVG must not declare a document type or entities.");

  const result = await page.evaluate((text) => {
    const fail = (message) => ({ error: message });
    const namespace = "http://www.w3.org/2000/svg";
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    if (doc.querySelector("parsererror")) return fail("SVG must be one well-formed XML document.");
    const root = doc.documentElement;
    if (root.localName !== "svg" || root.namespaceURI !== namespace) {
      return fail('SVG needs one root <svg xmlns="http://www.w3.org/2000/svg">.');
    }
    if ([...doc.childNodes].some((node) => node.nodeType === 7 || node.nodeType === 10)) {
      return fail("SVG must not contain processing instructions or a document type.");
    }
    const viewBoxTokens = root.getAttribute("viewBox")?.trim().split(/[\s,]+/);
    const svgNumber = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
    const viewBox = viewBoxTokens?.every((token) => svgNumber.test(token)) ? viewBoxTokens.map(Number) : null;
    if (!viewBox || viewBox.length !== 4 || !viewBox.every(Number.isFinite)
      || viewBox[2] <= 0 || viewBox[3] <= 0
      || viewBox.some((value) => Math.abs(value) > 100_000)) {
      return fail("SVG needs a valid viewBox with positive width and height.");
    }

    const shapes = {
      svg: "viewBox width height x y preserveAspectRatio",
      g: "", defs: "", title: "", desc: "",
      path: "d pathLength", rect: "x y width height rx ry pathLength", circle: "cx cy r pathLength",
      ellipse: "cx cy rx ry pathLength", line: "x1 x2 y1 y2 pathLength",
      polyline: "points pathLength", polygon: "points pathLength",
      text: "x y dx dy rotate textLength lengthAdjust", tspan: "x y dx dy rotate textLength lengthAdjust",
      linearGradient: "x1 x2 y1 y2 gradientUnits gradientTransform spreadMethod",
      radialGradient: "cx cy r fx fy fr gradientUnits gradientTransform spreadMethod",
      stop: "offset stop-color stop-opacity",
      clipPath: "clipPathUnits", mask: "x y width height maskUnits maskContentUnits",
      animate: "attributeName begin dur end min max repeatCount repeatDur from to by values keyTimes keySplines calcMode fill additive accumulate",
      animateTransform: "attributeName type begin dur end min max repeatCount repeatDur from to by values keyTimes keySplines calcMode fill additive accumulate",
    };
    const presentation = new Set(("id transform opacity fill fill-opacity fill-rule stroke stroke-width stroke-opacity "
      + "stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit clip-path clip-rule mask "
      + "font-size font-family font-weight font-style text-anchor dominant-baseline visibility display").split(" "));
    const geometry = new Set("x y x1 x2 y1 y2 cx cy r rx ry width height opacity fill-opacity stroke-opacity stroke-width stroke-dashoffset".split(" "));
    const references = [];
    const ids = new Set();
    const nodes = [root, ...root.querySelectorAll("*")];
    if (nodes.length > 3000) return fail("SVG source exceeds 3,000 elements.");
    for (const node of nodes) {
      const name = node.localName;
      if (node.namespaceURI !== namespace || !Object.hasOwn(shapes, name)) {
        return fail(`SVG element <${name}> is outside the supported vector subset.`);
      }
      if ([...node.childNodes].some((child) => child.nodeType === 7)) {
        return fail("SVG processing instructions are unsupported.");
      }
      let depth = 0;
      for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
        if (++depth > 64) return fail("SVG nesting exceeds 64 levels.");
      }
      const animation = name === "animate" || name === "animateTransform";
      const extra = new Set(shapes[name].split(" "));
      for (const attr of node.attributes) {
        if (node === root && attr.name === "xmlns" && attr.value === namespace) continue;
        if (attr.namespaceURI || (!extra.has(attr.name) && (animation || !presentation.has(attr.name)))) {
          return fail(`SVG attribute ${attr.name} is unsupported on <${name}>.`);
        }
        const value = attr.value.trim();
        if (value.length > 80_000 || /[\\]/.test(value)) return fail("SVG attribute contains an unsupported value.");
        if (attr.name === "id") {
          if (!/^[A-Za-z_][\w.-]*$/.test(value) || ids.has(value)) return fail("SVG IDs must be unique simple identifiers.");
          ids.add(value);
        }
        if (/url\s*\(/i.test(value)) {
          const hit = /^url\(\s*#([A-Za-z_][\w.-]*)\s*\)$/i.exec(value);
          if (!hit || !["fill", "stroke", "clip-path", "mask"].includes(attr.name) || animation) {
            return fail("SVG paint and mask URLs may reference only local IDs.");
          }
          references.push(hit[1]);
        }
      }
      if (animation) {
        const target = node.getAttribute("attributeName");
        const validTarget = name === "animate" ? geometry.has(target)
          : target === "transform" && /^(translate|scale|rotate|skewX|skewY)$/.test(node.getAttribute("type") || "");
        if (!validTarget) return fail("SVG animation may target only numeric geometry, opacity, or transforms.");
        for (const attr of ["begin", "dur", "end", "min", "max", "repeatDur"]) {
          const value = node.getAttribute(attr);
          if (value !== null && !/^(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)?$/.test(value.trim())) {
            return fail("SVG animation timing must use nonnegative numeric clocks without event triggers.");
          }
        }
        if (!node.hasAttribute("dur") || Number.parseFloat(node.getAttribute("dur")) <= 0) {
          return fail("SVG animation needs a positive duration.");
        }
        for (const attr of ["from", "to", "by", "values", "keyTimes", "keySplines"]) {
          const value = node.getAttribute(attr);
          if (value !== null && !/^[-+\d.eE\s,;%]+$/.test(value)) {
            return fail("SVG animation values must be numeric.");
          }
        }
      }
    }
    if (references.some((id) => !ids.has(id))) return fail("SVG contains an unresolved local paint or mask ID.");
    return { svg: new XMLSerializer().serializeToString(root) + "\n" };
  }, source);
  if (result.error) throw new Error(result.error);
  return result.svg;
}

export async function buildSourceExport(page, { format, html, css, width, height }) {
  if (format === "svg") {
    if (css.trim()) throw new Error("SVG source requires a standalone inline SVG scene without separate CSS.");
    return validateSvg(page, html);
  }
  const standalone = buildExportDocument(await sanitizeHtml(page, html), css);
  return format === "react" ? asReact(standalone, width, height) : standalone;
}
