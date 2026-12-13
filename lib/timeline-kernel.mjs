import { readFile } from "node:fs/promises";

let kernel;
export function loadTimelineKernel() {
  kernel ??= (async () => {
    const bytes = await readFile(new URL("../public/timeline.wasm", import.meta.url));
    return (await WebAssembly.instantiate(bytes)).instance;
  })().catch(() => undefined);
  return kernel;
}
