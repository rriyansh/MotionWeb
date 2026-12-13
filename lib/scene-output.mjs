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

// Require a referenced, changing keyframe sequence. CSS structure alone cannot
// prove that a composited scene is visible, so keep the prompt's timing checks too.
export function hasChangingKeyframes(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const animationValues = [...source.matchAll(/(?:^|[;{])\s*animation(?:-name)?\s*:\s*([^;}]+)/g)]
    .map(match => match[1].split(/[^\w-]+/));
  for (const match of source.matchAll(/@(?:-webkit-)?keyframes\s+([-\w]+)\s*\{\s*((?:[^{}]+\{[^{}]*\}\s*)+)\}/gi)) {
    if (!animationValues.some(tokens => tokens.includes(match[1]))) continue;
    const stops = [...match[2].matchAll(/\{([^{}]*)\}/g)]
      .map(stop => stop[1].replace(/\s+|;(?=\s*$)/g, ""));
    if (stops.length === 1 && stops[0]) return true; // one explicit stop can animate from underlying style
    if (new Set(stops).size > 1) return true;
  }
  return false;
}
