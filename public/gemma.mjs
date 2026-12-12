const MAX_BRIEF = 1600;
const MAX_MODEL_TEXT = 2000;
const DEFAULT_TIMEOUT_MS = 300_000;

const WORKER_URL = new URL("./gemma-worker.mjs", import.meta.url);

export function generateGemmaPrompt(brief, options) {
  return requestGemma("draft", brief, options);
}

export async function generateGemmaMotion(brief, { duration = 8, ...options } = {}) {
  const result = await requestGemma("motion", brief, options);
  return renderGemmaMotion(result, duration);
}

function requestGemma(kind, brief, { signal, onProgress = () => {} } = {}) {
  const input = typeof brief === "string" ? brief.trim() : "";
  if (!input) return Promise.reject(new Error("Enter a motion brief first."));
  if (input.length > MAX_BRIEF) {
    return Promise.reject(new Error(`Keep the motion brief under ${MAX_BRIEF} characters.`));
  }
  if (signal?.aborted) return Promise.reject(signal.reason);
  if (typeof Worker !== "function" || !globalThis.navigator?.gpu) {
    return Promise.reject(new Error("Gemma needs a WebGPU-capable browser on localhost or HTTPS."));
  }

  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_URL, { type: "module" });
    let deadline;
    const finish = (method, value) => {
      clearTimeout(deadline);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      method(value);
    };
    const abort = () => finish(reject, signal.reason);
    signal?.addEventListener("abort", abort, { once: true });
    deadline = setTimeout(() => finish(reject, new Error("Gemma did not finish in five minutes.")),
      DEFAULT_TIMEOUT_MS);

    worker.onmessage = ({ data }) => {
      if (data?.type === "progress" && typeof data.message === "string") {
        onProgress(data.message);
      } else if (data?.type === "result" && typeof data.text === "string" &&
          data.text.trim() && data.text.length <= MAX_MODEL_TEXT) {
        finish(resolve, data.text.trim());
      } else if (data?.type === "error" && typeof data.message === "string") {
        finish(reject, new Error(data.message));
      } else {
        finish(reject, new Error("Gemma returned an invalid response."));
      }
    };
    worker.onerror = () => finish(reject, new Error("Could not start the Gemma WebGPU worker."));
    worker.onmessageerror = () => finish(reject, new Error("Could not read the Gemma worker response."));
    worker.postMessage({ kind, brief: input });
  });
}

const escapeHtml = (value) => value.replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const motions = {
  rise: "translateY(2rem)",
  zoom: "scale(.88)",
  drift: "translateX(-2rem)",
  fade: "none",
};

export function renderGemmaMotion(result, duration = 8) {
  let spec;
  try {
    const cleaned = result.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    spec = JSON.parse(cleaned);
  } catch {
    throw new Error("Gemma could not draft a structured motion. Try a shorter, more specific brief.");
  }
  if (!spec || typeof spec.title !== "string" || !spec.title.trim() || spec.title.length > 100 ||
      (spec.subtitle !== undefined && (typeof spec.subtitle !== "string" || spec.subtitle.length > 180)) ||
      typeof spec.accent !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(spec.accent) ||
      typeof spec.background !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(spec.background) ||
      typeof spec.motion !== "string" || !Object.hasOwn(motions, spec.motion)) {
    throw new Error("Gemma returned an unsupported motion design. Try a different brief.");
  }

  const seconds = Number.isFinite(duration) ? Math.min(30, Math.max(1, duration)) : 8;
  const backgroundRgb = spec.background.slice(1).match(/../g).map((v) => {
    const channel = Number.parseInt(v, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const light = backgroundRgb[0] * .2126 + backgroundRgb[1] * .7152 + backgroundRgb[2] * .0722;
  const foreground = light > .179 ? "#000000" : "#ffffff";
  const title = escapeHtml(spec.title.trim());
  const subtitle = spec.subtitle?.trim() ? `<p>${escapeHtml(spec.subtitle.trim())}</p>` : "";
  return {
    html: `<section class="gemma-motion" data-motion-layout="studio"><div class="gemma-content" data-motion-safe><div class="gemma-mark" aria-hidden="true"></div><h1>${title}</h1>${subtitle}</div></section>`,
    css: `.gemma-motion { width:100%; height:100%; display:grid; place-items:center;
  padding:9vh 9vw; box-sizing:border-box; overflow:hidden; background:${spec.background}; color:${foreground};
  font-family:system-ui,sans-serif; }
.gemma-content { width:min(100%,110vmin); text-align:center; overflow-wrap:anywhere;
  animation:gemma-reveal ${seconds}s cubic-bezier(.2,.7,.2,1) both; }
.gemma-content h1 { margin:0; font-size:${title.length > 45 ? 4.5 : 7}vmin; line-height:1.06; }
.gemma-content p { margin:1rem 0 0; font-size:2.8vmin; line-height:1.3; }
.gemma-mark { margin:0 auto 1.3rem; width:4rem; height:.35rem; border-radius:1rem;
  background:${spec.accent}; }
@keyframes gemma-reveal {
  0% { opacity:0; transform:${motions[spec.motion]}; }
  ${Math.min(35,38/seconds)}%,100% { opacity:1; transform:none; }
}
@media(prefers-reduced-motion:reduce){.gemma-content{animation:none}}`,
  };
}
