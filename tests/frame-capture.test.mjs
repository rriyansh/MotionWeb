import assert from "node:assert/strict";
import { test } from "node:test";
import { createFrameCapture } from "../lib/frame-capture.mjs";

function testPage({ unsupported = false, closed = false, onScreenshotError } = {}) {
  const commands = [];
  const fallbackOptions = [];
  const directFrame = Buffer.from("direct");
  const fallbackFrame = Buffer.from("fallback");
  let detached = 0;
  const session = {
    async send(method, options) {
      commands.push([method, options]);
      if (method === "Page.captureScreenshot") {
        if (unsupported) throw new Error("Capture method unavailable");
        onScreenshotError?.();
        return { data: directFrame.toString("base64") };
      }
    },
    async detach() { detached++; },
  };
  const page = {
    context: () => ({ newCDPSession: async () => session }),
    async screenshot(options) {
      fallbackOptions.push(options);
      return fallbackFrame;
    },
    isClosed: () => closed,
  };
  return { page, commands, fallbackOptions, directFrame, fallbackFrame, detached: () => detached };
}

test("uses a lossless viewport capture and preserves a transparent canvas", async () => {
  const fixture = testPage();
  const capture = await createFrameCapture(fixture.page, { transparent: true });
  assert.deepEqual(await capture(), fixture.directFrame);
  assert.deepEqual(fixture.commands, [
    ["Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } }],
    ["Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false, optimizeForSpeed: false }],
  ]);
  assert.deepEqual(fixture.fallbackOptions, []);
});

test("uses faster lossless PNG encoding for video pipeline frames", async () => {
  const fixture = testPage();
  const capture = await createFrameCapture(fixture.page);
  assert.deepEqual(await capture(), fixture.directFrame);
  assert.equal(fixture.commands[0][0], "Page.captureScreenshot");
  assert.equal(fixture.commands[0][1].optimizeForSpeed, true);
});

test("falls back once for an unavailable compositor capture", async () => {
  const fixture = testPage({ unsupported: true });
  const capture = await createFrameCapture(fixture.page, { transparent: true });
  assert.deepEqual(await capture(), fixture.fallbackFrame);
  assert.deepEqual(await capture(), fixture.fallbackFrame);
  assert.equal(fixture.commands.filter(([method]) => method === "Page.captureScreenshot").length, 1);
  assert.deepEqual(fixture.fallbackOptions, [
    { type: "png", omitBackground: true, timeout: 30_000 },
    { type: "png", omitBackground: true, timeout: 30_000 },
  ]);
  assert.equal(fixture.detached(), 1);
});

test("does not retry when the renderer is cancelled or the page has closed", async () => {
  const controller = new AbortController();
  const cancelledPage = testPage();
  const cancelled = await createFrameCapture(cancelledPage.page, { signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, /abort/i);
  assert.deepEqual(cancelledPage.commands, []);
  const closedPage = testPage({ unsupported: true, closed: true });
  const closed = await createFrameCapture(closedPage.page);
  await assert.rejects(closed, /unavailable/);
  assert.deepEqual(closedPage.fallbackOptions, []);
});

for (const fallback of [false, true]) {
  test(`cancels an in-flight ${fallback ? "Playwright" : "CDP"} screenshot`, { timeout: 1000 }, async () => {
    const controller = new AbortController();
    const reason = new Error("cancelled during screenshot");
    const { promise: started, resolve: markStarted } = Promise.withResolvers();
    let fallbackCalls = 0;
    const stall = () => {
      markStarted();
      return new Promise(() => {});
    };
    const page = {
      context: () => ({
        newCDPSession: async () => {
          if (fallback) throw new Error("CDP unavailable");
          return { send: stall };
        },
      }),
      screenshot: () => { fallbackCalls++; return stall(); },
      isClosed: () => false,
    };
    const capture = await createFrameCapture(page, { signal: controller.signal });
    const result = capture();
    await started;
    controller.abort(reason);
    await assert.rejects(result, (error) => error === reason);
    assert.equal(fallbackCalls, Number(fallback));
  });
}
