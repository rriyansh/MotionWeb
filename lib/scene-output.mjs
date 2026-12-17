// Generated scenes use a bounded response budget; providers may enforce a lower limit.
export function sceneTokenBudget(aiConfig, env = process.env) {
  const cloud = aiConfig.mode === "api" && (aiConfig.apiKey || aiConfig.provider === "kilo");
  const key = cloud ? "MOTIONWEB_CLOUD_OUTPUT_TOKENS" : "MOTIONWEB_LOCAL_OUTPUT_TOKENS";
  const fallback = cloud ? (aiConfig.provider === "kilo" ? 8192 : 16384) : 8192;
  const upper = cloud ? 32768 : 16384;
  const raw = env[key]?.trim();
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  return Math.min(upper, Math.max(2048, Number(raw)));
}

// Detect an interrupted stylesheet without treating braces inside strings, escaped
// characters, or comments as syntax. This is a completeness check, not a sanitizer.
export function completeStylesheet(css) {
  if (!css?.trim()) return false;
  const stack = [];
  let quote = "";
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (char === "\\") {
      if (++i >= css.length) return false;
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) return false;
      i = end + 1;
      continue;
    }
    if ("{([".includes(char)) stack.push(char);
    else if ("})]".includes(char) && stack.pop() !== "{(["["})]".indexOf(char)]) return false;
  }
  return !quote && stack.length === 0;
}

export function asksForVisibleMotion(brief) {
  return !/\b(?:no animation|without animation|static (?:poster|image|frame)|still image)\b/i.test(brief) &&
    /\b(?:animat\w*|motion graphic\w*|choreograph\w*|keyframes|kinetic|stagger\w*|morph\w*)\b|एनिमेशन|एनीमेशन|मोशन/i.test(brief);
}

function stripComments(css) {
  const parts = [];
  let quote = "";
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "\\") { i++; continue; }
    if (quote) { if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) break;
      parts.push(css.slice(start, i), " ");
      i = end + 1;
      start = i + 1;
    }
  }
  parts.push(css.slice(start));
  return parts.join("");
}

// Require a referenced, changing keyframe sequence. CSS structure alone cannot
// prove that a composited scene is visible, so keep the prompt's timing checks too.
export function hasChangingKeyframes(css) {
  const source = stripComments(css);
  const animationValues = [...source.matchAll(/(?:^|[;{])\s*(?:-webkit-)?animation(?:-name)?\s*:\s*([^;}]+)/gi)]
    .map(match => match[1].split(/[^\w-]+/));
  const names = new Set(animationValues.flat());
  const headers = /@(?:-webkit-)?keyframes[ \t\r\n]+([-\w]+)[ \t\r\n]*\{/gi;
  let header;
  while ((header = headers.exec(source)) !== null) {
    let depth = 1;
    let start = 0;
    let quote = "";
    const stops = new Set();
    let count = 0;
    let i = headers.lastIndex;
    for (; i < source.length && depth; i++) {
      const ch = source[i];
      if (ch === "\\") { i++; continue; }
      if (quote) { if (ch === quote) quote = ""; continue; }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === "{" && ++depth === 2) start = i + 1;
      else if (ch === "}" && depth-- === 2 && names.has(header[1])) {
        const declaration = source.slice(start, i).replace(/\s+|;(?=\s*$)/g, "");
        if (declaration) stops.add(declaration);
        count++;
      }
    }
    headers.lastIndex = i;
    if (depth === 0 && (stops.size > 1 || (count === 1 && stops.size === 1))) return true;
  }
  return false;
}
