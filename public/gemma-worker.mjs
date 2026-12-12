import { recipe } from "./motion-kit.mjs";

const RUNTIME = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const MODEL = "onnx-community/gemma-3-270m-it-ONNX";
const REVISION = "2dbbfdb1b59bd034eb959428c6a7da9dd7ea27f0";
const progress = (message) => self.postMessage({ type: "progress", message });
const report = (message) => self.postMessage({ type: "error", message });

self.addEventListener("message", async ({ data }) => {
  if (typeof data?.brief !== "string" || !data.brief.trim() || data.brief.length > 1600 ||
      !["draft", "motion"].includes(data.kind)) {
    report("Gemma received an invalid brief.");
    return;
  }

  try {
    if (!await self.navigator.gpu?.requestAdapter()) {
      report("WebGPU is unavailable on this device. Use a template or a local Ollama model instead.");
      return;
    }
  } catch {
    report("The browser could not access a WebGPU adapter.");
    return;
  }

  let generator;
  try {
    progress("Loading the local Gemma model. First use downloads its files.");
    const { pipeline } = await import(RUNTIME);
    generator = await pipeline("text-generation", MODEL, {
      device: "webgpu",
      dtype: "q4",
      revision: REVISION,
    });
  } catch {
    report("Could not load Gemma. Check your connection, browser and available GPU memory.");
    return;
  }

  try {
    progress("Generating on this device…");
    const directive = data.kind === "motion"
      ? 'Design one motion title card. Output only a single JSON object with keys title (up to 100 characters), subtitle (up to 180 characters), accent (six-digit hex color beginning with #), background (six-digit hex color beginning with #), and motion (one of "rise", "zoom", "drift", "fade"). Example: {"title":"New Horizons","subtitle":"The next chapter","accent":"#C0FF60","background":"#141321","motion":"rise"}.'
      : "Write a concise motion-graphics brief that preserves the original intent and names the visual style, tempo, and animation beats. Return plain text only.";
    const result = await generator([
      { role: "user", content: `${recipe(data.brief)}\n${directive}\n\nBrief:\n${data.brief}` },
    ], { max_new_tokens: 170, do_sample: false, return_full_text: false });
    const value = result?.[0]?.generated_text;
    const text = typeof value === "string" ? value : Array.isArray(value)
      ? value.findLast((item) => item?.role === "assistant")?.content : null;
    if (typeof text !== "string" || !text.trim()) {
      report("Gemma returned no text. Try a more specific brief.");
      return;
    }
    self.postMessage({ type: "result", text: text.trim() });
  } catch {
    report("Gemma could not complete inference. Try a shorter brief or restart the browser.");
  }
}, { once: true });
