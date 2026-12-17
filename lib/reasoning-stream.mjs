// Some OpenAI-compatible providers put a reasoning trace in delta.content
// instead of a separate reasoning field. Filter it before any preview parser
// or reply callback sees it, including when markers span SSE chunks.
const OPEN = "<think>";
const CLOSE = "</think>";
const FENCE = "```";
const CODE = ["html_code", "css_code", "patch_html", "patch_css", "html", "css"];
const CODE_MARKERS = CODE.map((tag) => `<${tag}>`);
const THOUGHT = [OPEN, CLOSE];
const FENCED = [FENCE];
const OUTSIDE = [OPEN, CLOSE, FENCE, ...CODE_MARKERS];

export function createReasoningFilter(onText) {
  let pending = "";
  let depth = 0;
  let fence = false;
  let codeClose = "";
  let escaped = false;
  function consume(text, final = false) {
    const source = pending + text;
    // Match ASCII protocol markers without changing UTF-16 offsets in the source.
    const lower = source.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
    pending = "";
    let out = "";
    for (let i = 0; i < source.length;) {
      const ch = source[i];
      if ((ch === "<" || ch === "`") && !escaped) {
        const markers = depth ? THOUGHT : fence ? FENCED : codeClose ? [codeClose] : OUTSIDE;
        const marker = markers.find((candidate) => lower.startsWith(candidate, i));
        if (marker) {
          const literal = source.slice(i, i + marker.length);
          if (depth) {
            depth += marker === OPEN ? 1 : -1;
          } else if (marker === FENCE) {
            fence = !fence;
            out += literal;
          } else if (codeClose) {
            codeClose = "";
            out += literal;
          } else if (marker === OPEN) {
            depth = 1;
          } else if (marker !== CLOSE) {
            codeClose = "</" + marker.slice(1);
            out += literal;
          }
          i += marker.length;
          continue;
        }
        if (source.length - i < 16) {
          const suffix = lower.slice(i);
          const partial = markers.filter((candidate) => candidate.startsWith(suffix));
          if (partial.length && !final) {
            pending = source.slice(i);
            break;
          }
          // A cutoff think marker is not visible answer text. Preserve standalone
          // angle brackets and incomplete code syntax for the normal parser.
          if (final && !codeClose && !fence && suffix.length > 1 &&
              partial.some((v) => v === OPEN || v === CLOSE)) break;
        }
      }
      if (!depth) out += ch;
      escaped = ch === "\\" && !escaped && !depth;
      i++;
    }
    if (out) onText(out);
  }
  return { push: consume, finish: () => consume("", true) };
}

export function isTaggedReasoningModel(model) {
  return /(?:^|[\/_-])(?:reasoning|thinking|r1)(?:$|[\s/_.:-])/i.test(model ?? "");
}

export function sceneReasoningOptions(provider, model, maxTokens) {
  // NVIDIA's hosted schema documents top-level reasoning_budget for this exact
  // model: https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-nano-omni-30b-a3b-reasoning-infer
  if (provider === "nvidia" && /^nvidia\/nemotron-3-nano-omni-30b-a3b-reasoning$/i.test(model)) {
    return { reasoning_budget: Math.max(0, Math.min(1024, Math.floor(maxTokens / 8))) };
  }
  // This exact OpenRouter route documents reasoning.enabled. Generic gateways
  // do not necessarily accept their upstream vendor's additional fields.
  if (provider === "openrouter" && /^nvidia\/nemotron-3-nano-omni-30b-a3b-reasoning(?::free)?$/i.test(model)) {
    return { reasoning: { enabled: false, exclude: true } };
  }
  return {};
}
