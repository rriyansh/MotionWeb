import assert from "node:assert/strict";
import { test } from "node:test";
import { generateGemmaMotion, generateGemmaPrompt, renderGemmaMotion } from "../public/gemma.mjs";

const brief = "A warm title card with subtle motion.";
const spec = {
  title: '<Literal & "safe" title>', subtitle: "Step <one>", accent: "#FE8536",
  background: "#202020", motion: "rise",
};

test("renders only validated motion choices and escapes all text", () => {
  const style = renderGemmaMotion("\u0060\u0060\u0060json\n" + JSON.stringify(spec) + "\n\u0060\u0060\u0060", 32);
  assert.match(style.html, /&lt;Literal &amp; &quot;safe&quot; title&gt;/);
  assert.match(style.html, /Step &lt;one&gt;/);
  assert.doesNotMatch(style.html, /<Literal/);
  assert.match(style.css, /gemma-reveal 30s/);
  assert.match(style.css, /background:#202020; color:#ffffff/);
  assert.match(style.css, /translateY\(2rem\)/);
  for (const patch of [
    { title: " " }, { accent: "red" }, { background: "url(https://not-an-input.example)" },
    { motion: "constructor" }, { motion: {} }, { subtitle: { t: "invalid" } },
  ]) {
    assert.throws(() => renderGemmaMotion(JSON.stringify({ ...spec, ...patch })), /unsupported motion/);
  }
});

function fakeWorker(t, handle) {
  const orig = globalThis.Worker;
  const gpu = Object.getOwnPropertyDescriptor(navigator, "gpu");
  Object.defineProperty(navigator, "gpu", { configurable: true, value: {} });
  const created = [];
  class FakeWorker {
    constructor(url, options) {
      assert.match(url.href, /gemma-worker\.mjs|^data:/);
      assert.equal(options.type, "module");
      created.push(this);
    }
    postMessage(data) {
      handle(this, data);
    }
    terminate() {
      this.terminated = true;
    }
  }
  globalThis.Worker = FakeWorker;
  t.after(() => {
    if (orig === undefined) delete globalThis.Worker;
    else globalThis.Worker = orig;
    if (gpu) Object.defineProperty(navigator, "gpu", gpu);
    else delete navigator.gpu;
  });
  return created;
}

test("the browser API passes only the typed brief and supports progress", async (t) => {
  const created = fakeWorker(t, (worker, input) => {
    assert.deepEqual(input, { kind: "motion", brief });
    queueMicrotask(() => {
      worker.onmessage({ data: { type: "progress", message: "Loading locally" } });
      worker.onmessage({ data: { type: "result", text: JSON.stringify(spec) } });
    });
  });
  const logs = [];
  const result = await generateGemmaMotion(brief, {
    duration: 5, onProgress: (message) => logs.push(message), reference: { dataUrl: "never sent" },
  });
  assert.deepEqual(logs, ["Loading locally"]);
  assert.match(result.css, /gemma-reveal 5s/);
  assert.equal(created[0].terminated, true);
});

test("empty briefs and cancellation never change the current project", async (t) => {
  const workers = fakeWorker(t, () => {});
  await assert.rejects(generateGemmaPrompt(" "), /brief first/);
  const controller = new AbortController();
  const running = generateGemmaPrompt(brief, { signal: controller.signal });
  controller.abort();
  await assert.rejects(running, { name: "AbortError" });
  assert.equal(workers[0].terminated, true);
});

test("unsupported WebGPU never loads model assets", async () => {
  if (!globalThis.Worker && !navigator.gpu) {
    await assert.rejects(generateGemmaPrompt(brief), /WebGPU-capable browser/);
  }
});
